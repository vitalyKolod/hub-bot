import { useState } from 'react'
import { CalendarDays } from 'lucide-react'
import { todayMsk } from '@/lib/user-dates'
import { asDate, DateField, fullDate } from './date-field'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'

export function RegistrationFilter({ value, change }: { value: string; change: (value: string) => void }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const today = todayMsk()
  const date = asDate(text)
  const invalid = !date || date > today
  return <Popover open={open} onOpenChange={next => {
    if (next) setText(fullDate(value))
    setOpen(next)
  }}>
    <PopoverTrigger asChild>
      <button className="registration-trigger" title="Дата регистрации" aria-label="Дата регистрации" aria-pressed={!!value}>
        <CalendarDays size={18} />
      </button>
    </PopoverTrigger>
    <PopoverContent align="end" collisionPadding={12} className="registration-popup" aria-label="Дата регистрации">
      <form onSubmit={event => {
        event.preventDefault()
        if (invalid) return
        change(date)
        setOpen(false)
      }}>
        <strong>Дата регистрации <small>МСК</small></strong>
        <DateField label="Дата регистрации" text={text} today={today} change={setText} />
        {invalid && text.length === 10 && <small role="alert">{date ? 'Выбери прошедшую дату или сегодня' : 'Проверь дату'}</small>}
        <button className="accent-button" disabled={invalid}>Применить</button>
      </form>
    </PopoverContent>
  </Popover>
}
