import { count } from '@/lib/data'
import type { Subscription } from '@/lib/types'

type Term = Pick<Subscription, 'expiresAt' | 'daysLeft' | 'status'>

export function TermBar({ days }: { days: number }) {
  const ratio = Math.min(1, Math.max(0, days / 365))
  const color = ratio <= .1 ? '#ff555c' : ratio <= .4 ? '#ffbf38' : ratio <= .65 ? '#d2da39' : '#48db76'
  return <span aria-hidden className="term-bar">
    <span style={{ width: ratio * 100 + '%', backgroundColor: color }} />
  </span>
}

export function SubscriptionTerm({ subscription: s }: { subscription: Term }) {
  if (!s.expiresAt) return null
  const days = s.status === 'active' ? s.daysLeft : null
  const until = new Date(s.expiresAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  return <span className="subscription-term">
    <span>
      <time dateTime={s.expiresAt}>До {until}</time>
      {days !== null && <span>{days === 0 ? 'Сегодня' : <>{days % 10 === 1 && days % 100 !== 11 ? 'Остался' : 'Осталось'} {count(days, ['день', 'дня', 'дней'])}</>}</span>}
    </span>
    {days !== null && <TermBar days={days} />}
  </span>
}
