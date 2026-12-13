'use client'
import Link from 'next/link'
import { useEffect, useRef } from 'react'
import { animate, useReducedMotion } from 'motion/react'
import { CrmReport } from './crm-report'
import {
  UsersRound,
  UserRound,
  ReceiptText,
  Headphones,
  ClipboardCheck,
  ChevronRight,
} from 'lucide-react'
import { useData } from '@/lib/data'
import { ErrorState } from './ui'
// Reduced React Bits CountUp for integer totals. Only animate changes or the initial mount.
function CountUp({ to }: { to: number }) {
  const node = useRef<HTMLSpanElement>(null),
    last = useRef(0),
    reduce = useReducedMotion()
  useEffect(() => {
    const el = node.current
    if (!el || reduce || last.current === to) return
    const animation = animate(last.current, to, {
      duration: 0.4,
      ease: 'easeOut',
      onUpdate: (n) => {
        el.textContent = String(Math.round(n))
      },
    })
    last.current = to
    return () => {
      animation.stop()
      el.textContent = String(to)
    }
  }, [to, reduce])
  return (
    <span aria-label={String(to)} ref={node}>
      {to}
    </span>
  )
}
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
  const d = query.data
  if (!d) return query.error ? <ErrorState retry={query.refetch} /> : <div className="skeleton h-64" />
  return (
    <div className="metrics">
      <div className="metrics-data">
        {metrics.map(([key, label, href, Icon]) =>
          d[key] === null ? null : (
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
