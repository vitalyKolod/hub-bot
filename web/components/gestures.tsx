'use client'

import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useToast } from './toast'
import { reduced } from './hub-motion'

export function Gestures() {
  const marker = useRef<HTMLDivElement>(null)
  const client = useQueryClient()
  const toast = useToast()
  useEffect(() => {
    let active: HTMLElement | null = null
    function release() {
      if (!active) return
      active.removeAttribute('data-lit')
      active.style.removeProperty('--light-x')
      active.style.removeProperty('--light-y')
      active = null
    }
    let frame = 0
    let pointer: PointerEvent
    function move(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return
      pointer = event
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const { clientX, clientY, target } = pointer
        const card = target instanceof Element && target.closest<HTMLElement>(
          '.dashboard .card:not(.upcoming),.product.card,.team-actions .card,.stat.card,.support-guide,.profile-grid > .stack > .card')
        if (active !== card) release()
        if (!card || !card.isConnected || reduced()) return release()
        const rect = card.getBoundingClientRect()
        active = card
        card.dataset.lit = ''
        card.style.setProperty('--light-x', clientX - rect.left + 'px')
        card.style.setProperty('--light-y', clientY - rect.top + 'px')
      })
    }
    const clear = () => { cancelAnimationFrame(frame); frame = 0; release() }
    document.addEventListener('pointerleave', clear)
    document.addEventListener('scroll', clear, true)
    window.addEventListener('pointermove', move, { passive: true })
    return () => {
      document.removeEventListener('pointerleave', clear)
      document.removeEventListener('scroll', clear, true)
      window.removeEventListener('pointermove', move)
      cancelAnimationFrame(frame)
      release()
    }
  }, [])

  useEffect(() => {
    const badge = marker.current
    if (!badge || !('ontouchstart' in window || navigator.maxTouchPoints)) return
    let start: Touch | undefined
    let distance = 0
    let busy = false
    function reset() {
      document.removeEventListener('touchmove', pull)
      start = undefined
      distance = 0
      badge?.removeAttribute('style')
    }
    function begin(e: TouchEvent) {
      if (busy) return
      reset()
      if (window.scrollY > 0 || e.touches.length !== 1 || !(e.target instanceof Element) ||
          document.querySelector('[role=dialog], [role=alertdialog]') ||
          !e.target.closest('.workspace') || e.target.closest('input,textarea,select,button,video,[contenteditable],.messenger')) return
      for (let el: Element | null = e.target; el && el !== document.body; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return
      }
      start = e.touches[0]
      document.addEventListener('touchmove', pull, { passive: false })
    }
    function pull(e: TouchEvent) {
      if (!start || !badge) return
      const dy = e.touches[0].clientY - start.clientY
      if (e.touches.length !== 1 || dy < 0 || Math.abs(e.touches[0].clientX - start.clientX) > dy || window.scrollY > 0) return reset()
      if (!e.cancelable) return reset()
      e.preventDefault()
      if (dy < 6) { distance = 0; badge.removeAttribute('style'); return }
      distance = Math.min(dy, 130)
      badge.style.opacity = String(Math.min(1, distance / 95))
      badge.style.transform = 'translateY(' + distance * .6 + 'px)'
    }
    async function finish() {
      if (!start || !badge) return
      if (distance < 95) return reset()
      busy = true
      document.removeEventListener('touchmove', pull)
      start = undefined
      badge.dataset.busy = 'true'
      try {
        await client.refetchQueries({ type: 'active' }, { cancelRefetch: false, throwOnError: true })
        toast('Данные обновлены', 'accepted')
      } catch { toast('Не удалось обновить данные') }
      finally { busy = false; delete badge.dataset.busy; reset() }
    }
    document.addEventListener('touchstart', begin, { passive: true })
    document.addEventListener('touchend', finish)
    document.addEventListener('touchcancel', reset)
    return () => {
      document.removeEventListener('touchstart', begin)
      document.removeEventListener('touchmove', pull)
      document.removeEventListener('touchend', finish)
      document.removeEventListener('touchcancel', reset)
    }
  }, [client, toast])
  return <div ref={marker} className="pull-badge" aria-hidden="true" />
}
