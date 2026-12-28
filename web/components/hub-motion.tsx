'use client'

import { useCallback, type RefObject } from 'react'

const ease = 'cubic-bezier(.22,.72,.18,1)'
export function reduced() {
  const mode = document.documentElement.dataset.motion
  return mode === 'off' || mode === 'light' || window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// Existing nodes keep their media and focus while a filter changes the order.
export function useGridMotion(gridRef: RefObject<HTMLDivElement | null>) {
  return useCallback((root: HTMLDivElement | null) => {
    gridRef.current = root
    if (!root || reduced()) return
    let previous = new Map<HTMLElement, { x: number; y: number }>()
    const running = new Map<HTMLElement, Animation>()
    let width = 0
    function measure() {
      if (!root) return
      const next = new Map<HTMLElement, { x: number; y: number }>()
      // Measure settled positions, preserving the current visual offset on rapid filter changes.
      const offsets = new Map<HTMLElement, DOMMatrix>()
      for (const [node, animation] of running) {
        const transform = node.isConnected ? getComputedStyle(node).transform : 'none'
        if (transform !== 'none') offsets.set(node, new DOMMatrix(transform))
        animation.cancel()
      }
      running.clear()
      const bounds = root.getBoundingClientRect()
      for (const child of root.children) {
        if (!(child instanceof HTMLElement)) continue
        const rect = child.getBoundingClientRect()
        if (rect.top > innerHeight + 100) break
        if (rect.bottom >= -100) next.set(child, { x: rect.left - bounds.left, y: rect.top - bounds.top })
      }
      if (width === bounds.width && !reduced()) next.forEach(({ x, y }, node) => {
        const old = previous.get(node)
        if (!old) return
        const offset = offsets.get(node)
        const dx = old.x - x + (offset?.m41 ?? 0)
        const dy = old.y - y + (offset?.m42 ?? 0)
        if (!dx && !dy) return
        const animation = node.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: 'none' }],
          { duration: 240, easing: ease })
        running.set(node, animation)
        animation.onfinish = () => { if (running.get(node) === animation) running.delete(node) }
      })
      width = bounds.width
      previous = next
    }
    measure()
    const observer = new MutationObserver(measure)
    observer.observe(root, { childList: true, attributeFilter: ['data-layout'] })
    return () => {
      observer.disconnect()
      for (const animation of running.values()) animation.cancel()
      gridRef.current = null
    }
  }, [gridRef])
}

export function expandCard(event: Event) {
  const panel = event.currentTarget
  if (!(panel instanceof HTMLElement) || !panel.id || reduced()) return
  const source = document.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(panel.id)}"]`)
  if (!source) return
  const rect = source.getBoundingClientRect()
  const dx = rect.left + rect.width / 2 - innerWidth / 2
  const dy = rect.top + rect.height / 2 - innerHeight / 2
  const scale = Math.max(.45, Math.min(.92, rect.width / panel.offsetWidth))
  panel.style.setProperty('--return-x', dx + 'px')
  panel.style.setProperty('--return-y', dy + 'px')
  panel.style.setProperty('--return-scale', String(scale))
  panel.dataset.fromCard = 'true'
  panel.animate([
    { transform: `translate(${dx}px,${dy}px) scale(${scale})`, opacity: .15 },
    { transform: 'none', opacity: 1 },
  ], { duration: 300, easing: ease })
}

// Keep the real formatted amount in the accessibility tree and reserve its exact width.
export function RollingValue({ text }: { text: string }) {
  return <span className="rolling-value">
    {Array.from(text, (char, index) => /[0-9]/.test(char)
      ? <span className="rolling-digit" key={index + char}>
          <span data-before={(Number(char) + 9) % 10}>{char}</span>
        </span>
      : char)}
  </span>
}

export function flyToCart(button: HTMLElement) {
  if (reduced()) return
  const destination = Array.from(document.querySelectorAll<HTMLElement>('[data-cart-target]')).find(el => el.offsetWidth)
  const icon = button.closest('.card')?.querySelector('.product-icon img')
  if (!destination || !icon) return
  const from = button.getBoundingClientRect()
  const to = destination.getBoundingClientRect()
  const x = from.left + from.width / 2
  const y = from.top + from.height / 2
  const dx = to.left + to.width / 2 - x
  const dy = to.top + to.height / 2 - y
  const copy = icon.cloneNode(true) as HTMLElement
  copy.className = 'cart-flight'
  copy.style.left = x - 16 + 'px'
  copy.style.top = y - 16 + 'px'
  document.body.append(copy)
  const flight = copy.animate([
    { transform: 'none' },
    { transform: 'translate(' + dx * .5 + 'px,' + (dy * .5 - 45) + 'px) scale(.86)' },
    { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(.25)', opacity: .4 },
  ], { duration: 410, easing: 'ease-in-out' })
  flight.onfinish = flight.oncancel = () => copy.remove()
}
