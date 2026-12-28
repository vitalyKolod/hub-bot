'use client'
import Link from 'next/link'
import { CountUp } from './count-up'
import { lazy, Suspense } from 'react'
import { useListIntent } from './paged-list'
import {
  UsersRound,
  UserRound,
  ReceiptText,
  LockKeyhole,
  Headphones,
  ClipboardCheck,
  ChevronRight,
} from 'lucide-react'
import { useData, useHub } from '@/lib/data'
import { ErrorState } from './ui'
const CrmReport = lazy(() => import('./crm-report').then(m => ({ default: m.CrmReport })))
const metrics = [
  ['users', 'Пользователи', 'users', UserRound],
  ['teams', 'Команды', 'teams', UsersRound],
  ['pending', 'Чеки на проверке', 'payments', ReceiptText],
  ['chats', 'Открытые обращения', 'support', Headphones],
  ['checks', 'Заявки на проверку', 'review', ClipboardCheck],
] as const
type Overview = Record<(typeof metrics)[number][0], number | null>
export function Metrics({ periodSlot }: { periodSlot: HTMLDivElement | null }) {
  const query = useData<Overview>('/api/admin/overview?summary=1', 30000)
  const { me } = useHub()
  const charts = me.permissions.includes('users.view') || me.permissions.includes('payments.view')
  const intent = useListIntent()
  const d = query.data
  if (!d) return query.error ? <ErrorState retry={query.refetch} /> : <div className="skeleton h-64" />
  return (
    <div className="metrics">
      {d ? <div className="metrics-data">
        {metrics.map(([key, label, href, Icon]) =>
          d[key] === null ? (
            <button key={key} disabled className="stat card text-left" title="Недостаточно прав">
              <div className="between"><Icon size={20} /><LockKeyhole size={16} /></div>
              <strong>—</strong><span>{label}</span>
            </button>
          ) : (
            <Link key={key} {...intent('/admin/' + href)} className="stat card"  href={'/admin/' + href}>
              <div className="between">
                <Icon size={20} />
                <ChevronRight size={16} />
              </div>
              <strong>
                <CountUp to={d[key]} />
              </strong>
              <span>{label}</span>
            </Link>
          ),
        )}
      </div> : <div className="skeleton h-24" />}
      {charts && <Suspense fallback={<div className="skeleton h-64" />}><CrmReport periodSlot={periodSlot} /></Suspense>}
    </div>
  )
}
