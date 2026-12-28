'use client'

import { useSyncExternalStore } from 'react'
import { ArrowUp } from 'lucide-react'
import { reduced } from './hub-motion'
import './back-to-top.css'

function watchScrollPosition(update: () => void) {
  window.addEventListener('scroll', update, { passive: true })
  window.addEventListener('resize', update)
  return () => {
    window.removeEventListener('scroll', update)
    window.removeEventListener('resize', update)
  }
}

export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: reduced() ? 'instant' : 'smooth' })
}

export function BackToTop() {
  const visible = useSyncExternalStore(watchScrollPosition, () => window.scrollY > window.innerHeight, () => false)
  return visible ? (
    <button type="button" className="back-to-top" aria-label="Наверх" onClick={scrollToTop}>
      <ArrowUp size={22} aria-hidden="true" />
    </button>
  ) : null
}
