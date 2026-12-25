'use client'

import { Flower2, Leaf, Snowflake, Sun } from 'lucide-react'
import { useAppearancePreference } from './appearance-storage'
import './winter.css'

export const seasons = {
  winter: { label: 'Зима', icon: Snowflake },
  spring: { label: 'Весна', icon: Flower2 },
  summer: { label: 'Лето', icon: Sun },
  autumn: { label: 'Осень', icon: Leaf },
}
type Season = keyof typeof seasons
export const seasonNames = Object.keys(seasons) as Season[]

export function useSeason() {
  const { value, save } = useAppearancePreference('season')
  // Keep the existing opt-out when upgrading from the snow-only theme.
  const snow = useAppearancePreference('snow')
  const enabled = snow.value !== undefined && snow.value !== 'off'
  const automatic = !value || !Object.hasOwn(seasons, value)
  const month = value === undefined ? 0 : new Date().getMonth()
  const season = automatic ? seasonNames[Math.floor(((month + 1) % 12) / 3)] : value as Season
  function select(choice: Season | 'auto') {
    save(choice)
    if (!enabled) snow.save('on')
  }
  return { season, automatic, enabled, select, toggle: () => snow.save(enabled ? 'off' : 'on') }
}

export function Snowfall() {
  const { enabled, season } = useSeason()
  if (!enabled) return null
  return <div className="snowfall" data-season={season} aria-hidden="true">
    {Array.from({ length: 66 }, (_, i) => <span key={i} style={{
      left: ((i * 37 + 13) % 101) + '%',
      animationDuration: (14 + i * 7 % 17) + 's',
      animationDelay: -(i * 13.41 % 29) + 's',
    }}>{i % (season === 'winter' ? 5 : 3) === 0 && <i />}</span>)}
  </div>
}

export function SnowSwitch() {
  const { enabled, toggle, season } = useSeason()
  const Icon = seasons[season].icon
  const label = (enabled ? 'Выключить' : 'Включить') + ' сезонное оформление'
  return <button type="button" className="icon-btn snow-switch" onClick={toggle} data-season={season}
    aria-label={'Сезонное оформление · ' + seasons[season].label} aria-pressed={enabled} title={label}>
    <Icon size={19} />
  </button>
}
