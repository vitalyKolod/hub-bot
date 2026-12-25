'use client'

import { useEffect, useSyncExternalStore } from 'react'
import { Palette } from 'lucide-react'
import { SnowSwitch } from './winter'

const options = {
  color: { orange: 'Оранжевый', mint: 'Мятный', sky: 'Голубой', lilac: 'Сиреневый' },
  density: { low: 'Лёгкий', normal: 'Обычный', high: 'Густой' },
  motion: { full: 'Полные', light: 'Лёгкие', off: 'Выкл.' },
}
const defaults = { color: 'orange', density: 'normal', motion: 'full' }
type Setting = keyof typeof defaults
const event = 'hub.appearance'
let fallback = ''
function read() {
  if (fallback) return fallback
  try { return localStorage.getItem(event) || '' } catch { return '' }
}
function save(value: string) {
  try { localStorage.setItem(event, value); fallback = '' } catch { fallback = value }
  window.dispatchEvent(new Event(event))
}
function subscribe(update: () => void) {
  window.addEventListener(event, update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener(event, update)
    window.removeEventListener('storage', update)
  }
}
function useSettings() {
  const values = useSyncExternalStore(subscribe, read, () => '').split(',')
  const settings = { ...defaults }
  const keys = Object.keys(settings) as Setting[]
  keys.forEach((key, index) => {
    if (Object.hasOwn(options[key], values[index])) settings[key] = values[index]
  })
  return settings
}

export function ApplyAppearance() {
  const { color, density, motion } = useSettings()
  useEffect(() => {
    const root = document.documentElement.dataset
    root.color = color
    root.density = density
    root.motion = motion
  }, [color, density, motion])
  return null
}

export function Appearance() {
  const settings = useSettings()
  function change(key: Setting, value: string) {
    save(Object.values({ ...settings, [key]: value }).join(','))
  }
  function choices(key: Setting, title: string) {
    return <fieldset><legend>{title}</legend><div>
      {Object.entries(options[key]).map(([id, label]) => <button key={id}
        data-color={key === 'color' ? id : undefined} aria-label={label} title={label}
        aria-pressed={settings[key] === id} onClick={() => change(key, id)}>
        {key === 'color' ? <i/> : label}
      </button>)}
    </div></fieldset>
  }
  return <section className="card panel appearance">
    <h2><Palette size={18}/>Оформление</h2>
    {choices('color', 'Цвет акцента')}
    {choices('motion', 'Анимации')}
    <div className="between toolbar">Снег <SnowSwitch /></div>
    {choices('density', 'Интенсивность снега')}
  </section>
}
