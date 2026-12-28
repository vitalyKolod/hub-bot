'use client'

import { useEffect, useLayoutEffect } from 'react'
import { useAppearancePreference } from './appearance-storage'
import { Check, Palette, RotateCcw } from 'lucide-react'
import { SnowSwitch, seasons, seasonNames, useSeason } from './winter'

const colors: Record<string, string> = {
  honey: '#ffc661', lime: '#c3ec73', green: '#79da90', aqua: '#60d9e3',
  blue: '#91a6ff', pink: '#ff9acf', pearl: '#eeeef2', coral: '#ff626b',
  orange: '#ff812e', mint: '#73e5c4', sky: '#92cdff', lilac: '#c4a4ff',
}
const options = {
  color: {
    coral: 'Коралловый', orange: 'Оранжевый', honey: 'Медовый', lime: 'Лаймовый',
    green: 'Зелёный', mint: 'Мятный', aqua: 'Бирюзовый', sky: 'Голубой',
    blue: 'Васильковый', lilac: 'Сиреневый', pink: 'Розовый', pearl: 'Жемчужный',
  },
  density: { low: 'Лёгкий', normal: 'Обычный', high: 'Густой' },
  background: { grid: 'Сетка', aurora: 'Aurora', dots: 'Точки', eclipse: 'Затмение', waves: 'Волны', plain: 'Сплошной' },
  motion: { full: 'Полные', light: 'Лёгкие', off: 'Выкл.' },
}
const defaults = { color: 'orange', density: 'normal', motion: 'full', background: 'grid', tint: '' }
type Setting = keyof typeof options
const hex = /^#[a-f0-9]{6}$/i
function useSettings() {
  const { crm, value, save } = useAppearancePreference('appearance')
  const values = (value || '').split(',')
  const settings = { ...defaults, color: crm ? 'coral' : defaults.color }
  const keys = Object.keys(settings) as (keyof typeof defaults)[]
  keys.forEach((key, index) => {
    const candidate = values[index]
    if ((key === 'color' || key === 'tint') && hex.test(candidate)) settings[key] = candidate
    else if (key !== 'tint' && Object.hasOwn(options[key], candidate)) settings[key] = candidate
  })
  return { settings, crm, save, ready: value !== undefined }
}

export function ApplyAppearance() {
  const { settings: { color, density, motion, background, tint }, ready } = useSettings()
  useEffect(() => {
    const root = document.documentElement
    const events = ['pointermove', 'pointerdown', 'keydown', 'scroll', 'visibilitychange']
    const idleMs = 15000
    let deadline = 0
    let timer: number | undefined
    function pause() {
      window.clearTimeout(timer)
      timer = undefined
      root.toggleAttribute('data-effects-paused', true)
    }
    function check() {
      const remaining = deadline - performance.now()
      if (remaining > 0) timer = window.setTimeout(check, remaining)
      else pause()
    }
    function activity() {
      if (document.hidden) return pause()
      deadline = performance.now() + idleMs
      // Frequent pointer events only move the deadline, without re-rendering the app.
      if (timer !== undefined) return
      root.removeAttribute('data-effects-paused')
      timer = window.setTimeout(check, idleMs)
    }
    activity()
    for (const event of events) document.addEventListener(event, activity, { passive: true, capture: true })
    return () => {
      window.clearTimeout(timer)
      for (const event of events) document.removeEventListener(event, activity, true)
      root.removeAttribute('data-effects-paused')
    }
  }, [])
  useLayoutEffect(() => {
    if (!ready) return
    const { dataset: root, style } = document.documentElement
    style.setProperty('--custom-accent', hex.test(color) ? color : '')
    style.setProperty('--custom-tint', tint)
    root.color = color
    root.density = density
    root.motion = motion
    root.background = background
  }, [color, density, motion, background, tint, ready])
  return null
}

function ColorPicker({ label, value, change }: {
  label: string; value: string; change: (color: string) => void
}) {
  return <div className="theme-picker">
    <label>
      <input type="color" aria-label={label} value={value} onChange={event => change(event.target.value)} />
      {label}
    </label>
    <input key={value} defaultValue={value} aria-label={label + ' HEX'} maxLength={7} spellCheck={false}
      onKeyDown={event => {
        if (event.key === 'Escape') event.currentTarget.value = value
        if (event.key === 'Enter' || event.key === 'Escape') event.currentTarget.blur()
      }}
      onBlur={event => {
        const color = '#' + event.target.value.trim().replace(/^#/, '')
        if (hex.test(color)) change(color)
        else event.target.value = value
      }} />
  </div>
}

export function Appearance() {
  const { settings, crm, save } = useSettings()
  const { season, automatic, enabled, select } = useSeason()
  const isDefault = enabled && automatic && settings.color === (crm ? 'coral' : defaults.color) &&
    settings.background === defaults.background && !settings.tint && settings.motion === defaults.motion &&
    settings.density === defaults.density
  function change(key: keyof typeof defaults, value: string) {
    save(Object.values({ ...settings, [key]: value }).join(','))
  }
  const accent = hex.test(settings.color) ? settings.color : colors[settings.color]
  function choices(key: Setting, title: string) {
    return <fieldset className={key === 'color' ? 'accent-swatches' : undefined}><legend>{title}</legend><div>
      {Object.entries(options[key]).map(([id, label]) => <button key={id}
        data-background={key === 'background' ? id : undefined} data-color={key === 'color' ? id : undefined} aria-label={label} title={label}
        aria-pressed={settings[key] === id} onClick={() => change(key, id)}>
        {key === 'color' ? <i>{settings.color === id && <Check size={15} strokeWidth={3} />}</i> : label}
      </button>)}
    </div></fieldset>
  }
  return <section className={crm ? 'appearance' : 'card panel appearance'}>
    {!crm && <h2><Palette size={18}/>Оформление</h2>}
    {choices('color', 'Цвет акцента')}
    <ColorPicker label="Свой акцент" value={accent} change={color => change('color', color)} />
    {choices('background', 'Фон')}
    <div className="theme-tint">
      <ColorPicker label="Цвет фона" value={settings.tint || accent} change={color => change('tint', color)} />
      {settings.tint && <button className="textlink" onClick={() => change('tint', '')}>В цвет акцента</button>}
    </div>
    {choices('motion', 'Анимации')}
    <div className="between toolbar">Сезонное оформление <SnowSwitch /></div>
    <div className="season-options" role="group" aria-label="Выбор сезона">
      {seasonNames.map(id => <button key={id} type="button" data-season={id}
        aria-pressed={enabled && season === id} onClick={() => select(id)}>
        <i aria-hidden="true" />{seasons[id].label}
        {enabled && season === id && <Check size={14} strokeWidth={3} />}
      </button>)}
    </div>
    <label className="season-auto">
      <input type="checkbox" checked={automatic} onChange={() => select(automatic ? season : 'auto')} />
      По календарю
    </label>
    {enabled && (settings.motion === 'full' ? choices('density', 'Интенсивность эффекта') :
      <p className="muted text-sm">Для движения включи полные анимации.</p>)}
    <button className="secondary-button reset-theme" type="button" disabled={isDefault}
      onClick={() => { save(''); select('auto') }}>
      <RotateCcw size={15}/>Сбросить оформление
    </button>
  </section>
}
