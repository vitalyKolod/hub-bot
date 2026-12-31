import { CalendarDays } from 'lucide-react'

export function fullDate(value: string) {
  return value.split('-').reverse().join('.')
}
export function asDate(text: string) {
  if (!/^\d\d\.\d\d\.\d{4}$/.test(text)) return ''
  const iso = text.split('.').reverse().join('-')
  const ms = Date.parse(iso + 'T00:00:00Z')
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === iso ? iso : ''
}

export function DateField({ start, label, text, today, change }: {
  start?: boolean; label?: string; text: string; today: string; change: (value: string) => void
}) {
  const name = label ?? (start ? 'Начало периода' : 'Конец периода')
  return (
    <div className="report-date">
      {!label && (start ? 'С' : 'По')}
      <input
        aria-label={name}
        inputMode="numeric"
        placeholder="ДД.ММ.ГГГГ"
        value={text}
        onChange={(e) => {
          const value = e.target.value
          if (/^\d{4}-\d\d-\d\d$/.test(value)) return change(fullDate(value))
          const digits = value.replace(/\D/g, '').slice(0, 8)
          change([digits.slice(0, 2), digits.slice(2, 4), digits.slice(4)].filter(Boolean).join('.'))
        }}
        onFocus={(e) => e.target.select()}
      />
      <span className="report-calendar">
        <CalendarDays size={17} />
        <input aria-label={name + ' в календаре'} type="date" max={today} value={asDate(text)}
          onChange={(e) => change(fullDate(e.target.value))} />
      </span>
    </div>
  )
}
