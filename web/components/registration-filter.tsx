import { useState, useRef } from 'react'
import dynamic from 'next/dynamic'
import { CalendarDays, Keyboard, CalendarArrowDown, CalendarArrowUp, ArrowDownAZ, ArrowDownZA } from 'lucide-react'
import { todayMsk } from '@/lib/user-dates'
import { asDate, fullDate, maskDate } from './date-field'
import { Popover, PopoverContent, PopoverAnchor } from './ui/popover'

import { Select, SelectTrigger, SelectContent, SelectValue, SelectItem } from './ui/select'

const orders = { newest: 'Сначала новые', oldest: 'Сначала старые', az: 'От А до Я', za: 'От Я до А' }
const orderIcons = { newest: CalendarArrowDown, oldest: CalendarArrowUp, az: ArrowDownAZ, za: ArrowDownZA }
export type UserOrder = keyof typeof orders

const RegistrationCalendar = dynamic(() => import('./registration-calendar'), {
  loading: () => <div className="skeleton h-72" role="status" aria-label="Загружаем календарь" />,
})

export function RegistrationFilter({ value, change, order, sort }: {
  value: string; change: (value: string) => void; order: UserOrder; sort: (order: UserOrder) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  const pendingCalendar = useRef(false)
  const OrderIcon = orderIcons[order]
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [manual, setManual] = useState(false)
  function choose(day: string) {
    change(day)
    setOpen(false)
  }
  const today = todayMsk()
  const date = asDate(text)
  const invalid = !date || date > today
  return <Popover open={open} onOpenChange={setOpen}>
    <Select value={order} onValueChange={key => {
      if (key === 'date') pendingCalendar.current = true
      else sort(key as UserOrder)
    }}>
      <PopoverAnchor asChild data-slot="select-trigger">
        <SelectTrigger ref={trigger} aria-label="Сортировка" className="hub-choice">
          <SelectValue>
            <span className="user-sort" title={orders[order]}>
              <OrderIcon size={17} /><span>{orders[order]}</span>
            </span>
          </SelectValue>
        </SelectTrigger>
      </PopoverAnchor>
      <SelectContent position="popper" sideOffset={5} onCloseAutoFocus={event => {
        // Wait for the select's focus trap to close before opening the calendar.
        if (!pendingCalendar.current) return
        event.preventDefault()
        pendingCalendar.current = false
        setText(fullDate(value))
        setManual(false)
        setOpen(true)
      }}>
        <SelectItem value="date"><CalendarDays size={17} />Выбрать дату…</SelectItem>
        {Object.entries(orders).map(([key, label]) => {
          const Icon = orderIcons[key as UserOrder]
          return <SelectItem key={key} value={key}><Icon size={17} />{label}</SelectItem>
        })}
      </SelectContent>
    </Select>
    <PopoverContent align="end" collisionPadding={12} className="registration-popup" aria-label="Дата регистрации"
      onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus() }}>
      <div className="registration-title">
        <strong>Дата регистрации <small>МСК</small></strong>
        <button type="button" aria-label={manual ? 'Показать календарь' : 'Ввести дату вручную'}
          title={manual ? 'Показать календарь' : 'Ввести дату вручную'} onClick={() => setManual(!manual)}>
          {manual ? <CalendarDays size={18} /> : <Keyboard size={19} />}
        </button>
      </div>
      {manual ? <form onSubmit={event => {
        event.preventDefault()
        if (!invalid) choose(date)
      }}>
        <div className="report-date">
          <input autoFocus inputMode="numeric" aria-label="Дата регистрации" placeholder="ДД.ММ.ГГГГ"
            value={text} onChange={e => setText(maskDate(e.target.value))} onFocus={e => e.target.select()} />
        </div>
        {invalid && text.length === 10 && <small role="alert">{date ? 'Выбери прошедшую дату или сегодня' : 'Проверь дату'}</small>}
        <button className="accent-button" disabled={invalid}>Применить</button>
      </form> : <RegistrationCalendar today={today} value={value} choose={choose} />}
    </PopoverContent>
  </Popover>
}
