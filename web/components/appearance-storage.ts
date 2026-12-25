'use client'

import { usePathname } from 'next/navigation'
import { useSyncExternalStore } from 'react'

const changed = 'hub.appearance'
const fallback = new Map<string, string>()

function subscribe(update: () => void) {
  window.addEventListener(changed, update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener(changed, update)
    window.removeEventListener('storage', update)
  }
}

export function useAppearancePreference(name: 'appearance' | 'snow' | 'season') {
  const path = usePathname()
  const crm = path === '/admin' || path.startsWith('/admin/')
  const key = (crm ? 'hub.crm.' : 'hub.') + name

  function read() {
    if (fallback.has(key)) return fallback.get(key)
    try { return localStorage.getItem(key) ?? '' } catch { return '' }
  }
  const value = useSyncExternalStore(subscribe, read, () => undefined)
  function save(next: string) {
    try { localStorage.setItem(key, next); fallback.delete(key) }
    catch { fallback.set(key, next) }
    window.dispatchEvent(new Event(changed))
  }
  return { crm, value, save }
}
