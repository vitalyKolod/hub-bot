'use client'
import Link from 'next/link'
import { CountUp } from './count-up'
import { CrmReport, useReport } from './crm-report'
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
const metrics = [
  ['users', 'Пользователи', 'users', UserRound],
  ['teams', 'Команды', 'teams', UsersRound],
  ['pending', 'Чеки на проверке', 'payments', ReceiptText],
  ['chats', 'Открытые обращения', 'support', Headphones],
  ['checks', 'Заявки на проверку', 'review', ClipboardCheck],
] as const
type Overview = Record<(typeof metrics)[number][0], number | null>
export function Metrics() {
  const query = useData<Overview>('/api/admin/overview?summary=1', 30000)
  const { me } = useHub()
  const report = useReport('days=all', me.permissions.some(p => ['users.view', 'payments.view'].includes(p)))
  const d = query.data
  if (!d || report.isLoading) return query.error ? <ErrorState retry={query.refetch} /> : <div className="skeleton h-64" />
  return (
    <div className="metrics">
      <div className="metrics-data">
        {metrics.map(([key, label, href, Icon]) =>
          d[key] === null ? (
            <button key={key} disabled className="stat card text-left" title="Недостаточно прав">
              <div className="between"><Icon size={20} /><LockKeyhole size={16} /></div>
              <strong>—</strong><span>{label}</span>
            </button>
          ) : (
            <Link key={key} className="stat card" href={'/admin/' + href}>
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
      </div>
      {(d.users !== null || d.pending !== null) && <CrmReport />}
    </div>
  )
}
