'use client'

import { useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Area, AreaChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { CalendarDays, ChartNoAxesCombined, ChevronLeft, ChevronRight, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { useData, initials } from '@/lib/data'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { Choice } from './controls'
import { ErrorState } from './ui'

const labels = {
  starts: 'Первые запуски',
  registrations: 'Регистрации',
  payments: 'Оплаты',
  payers: 'Плательщики',
}
const series = { starts: '#a597ff', registrations: '#ff812e' }
const palette: Record<string, string> = {
  СБП: '#ff893c', Карта: '#a597ff', Криптовалюта: '#65d6b0', Другое: '#80caff',
}
const presets = { 1: 'Сегодня', 7: '7 дней', 14: '14 дней', 30: '30 дней', 90: '90 дней', custom: 'Свой период' }

type Dates = { from: string; to: string }
type Amounts = { rub: number; usd: number }
type Activity = {
  starts: number
  registrations: number
  trend: { date: string; through: string; starts: number; registrations: number }[]
}
type Payments = Amounts & { count: number; payers: number; methods: { name: string; count: number }[] }
type Report = Dates & { today: string; audience: Activity | null; payments: Payments | null }
type Selection = { kind: keyof typeof labels; method?: string }
type Open = (selection: Selection) => void
type Detail = {
  userId: number
  name?: string
  username?: string
  at: string
} & ({ method?: never } | (Amounts & { method: string }))

const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 })
function sums({ rub, usd }: Amounts) {
  return [rub ? format.format(rub / 100) + ' ₽' : '', usd ? format.format(usd / 100) + ' $' : '']
    .filter(Boolean).join(' · ') || '0 ₽'
}
function shortDate(value: string) {
  return value.slice(8) + '.' + value.slice(5, 7)
}
function fullDate(value: string) {
  return value.split('-').reverse().join('.')
}
function asDate(text: string) {
  if (!/^\d\d\.\d\d\.\d{4}$/.test(text)) return ''
  const iso = text.split('.').reverse().join('-')
  const ms = Date.parse(iso + 'T00:00:00Z')
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === iso ? iso : ''
}

function DateField({ start, text, today, change }: {
  start?: boolean; text: string; today: string; change: (value: string) => void
}) {
  const name = start ? 'Начало периода' : 'Конец периода'
  return (
    <div className="report-date">
      {start ? 'С' : 'По'}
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

function Period({
  report, preset, change,
}: {
  report: Report
  preset: string
  change: (params: string) => void
}) {
  const [first, setFirst] = useState(fullDate(report.from))
  const [last, setLast] = useState(fullDate(report.to))
  const from = asDate(first)
  const to = asDate(last)
  const [edit, setEdit] = useState(false)
  const error = !from || !to ? 'Укажи даты в формате ДД.ММ.ГГГГ.'
    : from > to ? 'Начало периода должно быть не позже конца.'
    : to > report.today ? 'Выбери дату не позже сегодняшней.' : ''
  return (
    <form
      className="report-period"
      onSubmit={(e) => {
        e.preventDefault()
        if (!error) change(new URLSearchParams({ from, to }).toString())
      }}
    >
      <div className="period-name"><CalendarDays size={18} />Период <span>МСК</span></div>
      <Choice
        label="Период"
        value={edit ? 'custom' : preset}
        options={presets}
        change={(value) => {
          if (value === 'custom') return setEdit(true)
          setEdit(false)
          if (value === preset) {
            setFirst(fullDate(report.from))
            setLast(fullDate(report.to))
          }
          change('days=' + value)
        }}
      />
      <DateField start text={first} today={report.today} change={(v) => { setEdit(true); setFirst(v) }} />
      <DateField text={last} today={report.today} change={(v) => { setEdit(true); setLast(v) }} />
      <button type="submit" className="secondary-button" disabled={!!error}>Показать</button>
      {error && <span role="alert">{error}</span>}
    </form>
  )
}

function Audience({ data, open }: { data: Activity; open: Open }) {
  const keys = Object.keys(series) as (keyof typeof series)[]
  return (
    <section className="card report-card">
      <h2><ChartNoAxesCombined />Аудитория</h2>
      <div className="report-counts">
        {keys.map((kind) => (
          <button key={kind} onClick={() => open({ kind })}>
            <span><i style={{ background: series[kind] }} />{labels[kind]}</span>
            <strong>{format.format(data[kind])}<ChevronRight size={16} /></strong>
          </button>
        ))}
      </div>
      <div className="crm-chart">
        {data.starts + data.registrations === 0 ? (
          <p>За этот период нет записей о запусках и регистрациях.</p>
        ) : (
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <AreaChart data={data.trend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                {keys.map((kind) => (
                  <linearGradient key={kind} id={kind} x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor={series[kind]} stopOpacity={0.36} />
                    <stop offset="99%" stopColor={series[kind]} stopOpacity={0.01} />
                  </linearGradient>
                ))}
              </defs>
              <CartesianGrid vertical={false} stroke="#ffffff13" />
              <XAxis dataKey="date" tickFormatter={shortDate} minTickGap={18} tickMargin={9}
                tick={{ fill: '#aaa' }} axisLine={false} tickLine={false} />
              <YAxis width={28} allowDecimals={false} tick={{ fill: '#aaa' }} axisLine={false} tickLine={false} />
              <Tooltip
                labelFormatter={(value) => {
                  const point = data.trend.find((p) => p.date === value)
                  return point && point.through !== value
                    ? fullDate(point.date) + ' – ' + fullDate(point.through)
                    : fullDate(String(value))
                }}
                contentStyle={{ background: '#202020', border: '1px solid #444', borderRadius: 14 }}
              />
              {keys.map((kind) => (
                <Area key={kind} type="monotone" isAnimationActive={false}
                  dataKey={kind} name={labels[kind]} stroke={series[kind]} strokeWidth={2}
                  dot={data.trend.length === 1 ? { r: 4 } : false} fill={'url(#' + kind + ')'} />
              ))}
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  )
}

function Revenue({ data, open }: { data: Payments; open: Open }) {
  const methods = data.methods.map((item) => ({ ...item, fill: palette[item.name] }))
  return (
    <section className="card report-card">
      <h2><Wallet />Оплаты</h2>
      <div className="report-counts revenue">
        <button onClick={() => open({ kind: 'payments' })}>
          <span>Подтверждено</span>
          <strong>{sums(data)}<ChevronRight size={16} /></strong>
        </button>
        <button onClick={() => open({ kind: 'payers' })}>
          <span>Плательщики</span>
          <strong>{data.payers}<ChevronRight size={16} /></strong>
        </button>
      </div>
      <div className="method-breakdown">
        <div className="payment-ring">
          {data.count > 0 && (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <Pie data={methods} dataKey="count" nameKey="name" innerRadius="77%" outerRadius="98%"
                  cornerRadius={4} paddingAngle={methods.length > 1 ? 3 : 0} stroke="none"
                  startAngle={90} endAngle={-270} isAnimationActive={false}
                  onClick={(_, index) => open({ kind: 'payments', method: methods[index].name })} />
              </PieChart>
            </ResponsiveContainer>
          )}
          <button aria-label={'Все оплаты за период · ' + data.count} onClick={() => open({ kind: 'payments' })}>
            <strong>{data.count}</strong>Оплаты
          </button>
        </div>
        <div className="method-list">
          {data.count === 0 ? <p>Подтверждённых оплат за этот период нет.</p> : methods.map((m) => (
            <button key={m.name} onClick={() => open({ kind: 'payments', method: m.name })}>
              <i style={{ background: m.fill }} />{m.name}
              <strong>{m.count}</strong>
              <span>{Math.round(m.count / data.count * 100)}%</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function Details({ selection, dates }: { selection: Selection; dates: Dates }) {
  const { kind, method } = selection
  const [page, setPage] = useState(0)
  const params = new URLSearchParams({ kind, from: dates.from, to: dates.to, page: String(page) })
  if (method) params.set('method', method)
  const query = useData<{ total: number; size: number; items: Detail[] }>(
    '/api/admin/analytics/details?' + params, 30000,
  )
  const data = query.data
  const pages = data ? Math.ceil(data.total / data.size) : 0
  return (
    <DialogContent className="report-dialog" aria-describedby={undefined}>
      <div>
        <DialogTitle>{method || labels[kind]}{data && ' · ' + data.total}</DialogTitle>
        <small>{fullDate(dates.from)} – {fullDate(dates.to)} · МСК</small>
      </div>
      {query.error ? <ErrorState retry={query.refetch} message={query.error.message} />
        : !data ? <div className="skeleton h-32" />
        : !data.items.length ? <p className="muted">За выбранный период записей нет.</p>
        : (
          <ul className="report-rows">
            {data.items.map((row, i) => {
              const name = row.name || (row.username ? '@' + row.username : 'ID ' + row.userId)
              return (
                <li key={row.userId + ':' + i}>
                  <span className="avatar" aria-hidden>{row.name || row.username ? initials(name) : '#'}</span>
                  <div>
                    <strong>{name}</strong>
                    {(row.name || row.username) && (
                      <small>{row.name && row.username && '@' + row.username + ' · '}ID {row.userId}</small>
                    )}
                    {row.method && <small>{row.method}</small>}
                  </div>
                  <div>
                    {row.method && <strong>{sums(row)}</strong>}
                    <small>{new Date(row.at).toLocaleString('ru-RU', {
                      timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'short',
                    })}</small>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      {(pages > 1 || page > 0) && (
        <div className="actions justify-end">
          <button className="icon-btn" aria-label="Предыдущая страница" disabled={!page}
            onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></button>
          {page + 1} / {pages}
          <button className="icon-btn" aria-label="Следующая страница" disabled={page + 1 >= pages}
            onClick={() => setPage(page + 1)}><ChevronRight size={17} /></button>
        </div>
      )}
    </DialogContent>
  )
}

export function CrmReport() {
  const [params, setParams] = useState('days=14')
  const [selection, select] = useState<Selection>()
  const path = '/api/admin/analytics?' + params
  const report = useQuery({
    queryKey: [path], queryFn: () => api<Report>(path),
    placeholderData: keepPreviousData, refetchInterval: 30000,
  })
  const data = report.data
  if (!data) return report.error
    ? <ErrorState retry={report.refetch} message={report.error.message} />
    : <div className="skeleton h-64" />
  const preset = new URLSearchParams(params).get('days') || 'custom'
  return (
    <div className="crm-report">
      <Period key={data.from + data.to + preset} report={data} preset={preset} change={setParams} />
      <div className="report-panels" aria-busy={report.isPlaceholderData}>
        {data.audience && <Audience data={data.audience} open={select} />}
        {data.payments && <Revenue data={data.payments} open={select} />}
      </div>
      <Dialog open={!!selection} onOpenChange={(open) => { if (!open) select(undefined) }}>
        {selection && <Details selection={selection} dates={data} />}
      </Dialog>
    </div>
  )
}
