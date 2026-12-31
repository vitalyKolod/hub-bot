import { format, parseISO, subDays } from 'date-fns'
import { ru } from 'date-fns/locale/ru'
import { Calendar } from './ui/calendar'

export default function RegistrationCalendar({ today, value, choose }: {
  today: string; value: string; choose: (iso: string) => void
}) {
  // Calendar cells are local civil dates. The API applies Moscow midnight.
  const now = parseISO(today)
  const selected = value ? parseISO(value) : undefined
  const select = (day: Date) => choose(format(day, 'yyyy-MM-dd'))
  return <>
    <Calendar mode="single" required locale={ru} weekStartsOn={1}
      today={now} selected={selected} defaultMonth={selected ?? now}
      endMonth={now} disabled={{ after: now }} onSelect={select}
      formatters={{ formatCaption: date => format(date, 'LLLL yyyy', { locale: ru }) }}
      labels={{ labelPrevious: () => 'Предыдущий месяц', labelNext: () => 'Следующий месяц' }}
      className="w-full p-0" />
    <div className="registration-shortcuts">
      <button type="button" onClick={() => choose(today)}>Сегодня</button>
      <button type="button" onClick={() => select(subDays(now, 1))}>Вчера</button>
    </div>
  </>
}
