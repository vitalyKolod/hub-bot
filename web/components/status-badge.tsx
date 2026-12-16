import type { Subscription } from '@/lib/types'
export function StatusBadge({ subscription: s }: { subscription: Pick<Subscription, 'status' | 'daysLeft'> }) {
  const soon = s.status === 'active' && s.daysLeft !== null && s.daysLeft <= 14
  return (
    <span className={'badge ' + (soon ? 'soon' : s.status)}>
      {soon
        ? 'До ' + s.daysLeft + ' дн.'
        : {
            active: 'Активна',
            pending: 'На проверке',
            expired: 'Истекла',
            rejected: 'Отклонена',
            none: 'Неактивна',
          }[s.status]}
    </span>
  )
}
