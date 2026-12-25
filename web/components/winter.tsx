'use client'

import { Snowflake } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import './winter.css'

const key = 'hub.snow'
let fallback = true

function subscribe(update: () => void) {
  window.addEventListener('storage', update)
  window.addEventListener(key, update)
  return () => {
    window.removeEventListener('storage', update)
    window.removeEventListener(key, update)
  }
}

function read() {
  try { return localStorage.getItem(key) !== 'off' }
  catch { return fallback }
}

function toggle() {
  fallback = !read()
  try { localStorage.setItem(key, fallback ? 'on' : 'off') }
  catch { /* Storage is optional in private WebViews. */ }
  window.dispatchEvent(new Event(key))
}

function useSnow() {
  return useSyncExternalStore(subscribe, read, () => false)
}

export function Snowfall() {
  const enabled = useSnow()
  if (!enabled) return null
  return <div className="snowfall" aria-hidden="true">
    {Array.from({ length: 66 }, (_, i) => <span key={i} style={{
      left: ((i * 37 + 13) % 101) + '%',
      animationDuration: (14 + i * 7 % 17) + 's',
      animationDelay: -(i * 13.41 % 29) + 's',
    }}>{i % 5 === 0 ? '❄' : ''}</span>)}
  </div>
}

export function SnowSwitch() {
  const enabled = useSnow()
  return <button type="button" className="icon-btn snow-switch" onClick={toggle}
    aria-label="Снег" aria-pressed={enabled} title={enabled ? 'Выключить снег' : 'Включить снег'}>
    <Snowflake size={19} />
  </button>
}
