'use client'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { animate, useReducedMotion } from 'motion/react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  UsersRound,
  UserRound,
  ReceiptText,
  Headphones,
  ClipboardCheck,
  ChartNoAxesCombined,
  ChevronRight,
} from 'lucide-react'
import { useData } from '@/lib/data'
import { Choice } from './controls'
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
type Overview = Record<(typeof metrics)[number][0], number | null> & {
  trend: { date: string; users: number; orders: number }[]
}
export function Metrics() {
  const query = useData<Overview>('/api/admin/overview', 30000),
    [period, set] = useState('14')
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
      {(d.users !== null || d.pending !== null) && (
        <section className="card panel">
          <div className="between flex-wrap mb-5">
            <h2>
              <ChartNoAxesCombined />
              Динамика
            </h2>
            <div>
              <Choice label="Период" value={period} change={set} options={{ 7: '7 дней', 14: '14 дней' }} />
            </div>
          </div>
          <div className="chart-key">
            {d.users !== null && <span>Регистрации</span>}
            {d.pending !== null && <span className="order">Заказы</span>}
          </div>
          <div className="crm-chart">
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <AreaChart
                data={d.trend.slice(-Number(period))}
                margin={{ top: 12, right: 14, left: 0, bottom: 0 }}
              >
                <defs>
                  {['#ff812e', '#a597ff'].map((color, i) => (
                    <linearGradient key={i} id={'area' + i} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" stopColor={color} stopOpacity={0.36} />
                      <stop offset="99%" stopColor={color} stopOpacity={0.01} />
                    </linearGradient>
                  ))}
                </defs>
                <CartesianGrid vertical={false} stroke="#ffffff13" />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => v.slice(8) + '.' + v.slice(5, 7)}
                  minTickGap={18}
                  axisLine={false}
                  tickLine={false}
                  tickMargin={10}
                />
                <YAxis width={26} allowDecimals={false} axisLine={false} tickLine={false} />
                <Tooltip
                  labelFormatter={(v) => String(v).split('-').reverse().join('.')}
                  contentStyle={{ background: '#202020', border: '1px solid #444', borderRadius: 14 }}
                />
                {d.users !== null && (
                  <Area
                    isAnimationActive={false}
                    type="monotone"
                    dataKey="users"
                    name="Регистрации"
                    stroke="#ff812e"
                    fill="url(#area0)"
                  />
                )}
                {d.pending !== null && (
                  <Area
                    isAnimationActive={false}
                    type="monotone"
                    dataKey="orders"
                    name="Заказы"
                    stroke="#a597ff"
                    fill="url(#area1)"
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  )
}
