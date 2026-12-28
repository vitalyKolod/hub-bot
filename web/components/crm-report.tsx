'use client'
import Link from 'next/link'
import type { ReceiptPayment } from '@/lib/receipt-file'
import { ReceiptViewer } from './receipt-preview'
import { ListPagination } from './list-pagination'
import { CountUp } from './count-up'
import { useReducedMotion } from 'motion/react'
import { UserAvatar } from './user-avatar'

import { createPortal } from 'react-dom'
import { useId, useState } from 'react'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { Area, AreaChart, CartesianGrid, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowLeft, ReceiptText, CalendarDays, Check, ChevronDown, ChartNoAxesCombined, ChevronRight, Wallet } from 'lucide-react'
import { api } from '@/lib/api'
import { useData, useHub } from '@/lib/data'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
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
const presets: Record<string, string> = { 1: 'Сегодня', 7: '7 дней', 14: '14 дней', 30: '30 дней', 90: '90 дней', all: 'За весь период' }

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
  payment?: ReceiptPayment
  count?: number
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

function DateRange({ report, change }: { report: Dates & { today: string }; change: (params: string) => void }) {
  const [first, setFirst] = useState(fullDate(report.from))
  const [last, setLast] = useState(fullDate(report.to))
  const from = asDate(first)
  const to = asDate(last)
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
      <DateField start text={first} today={report.today} change={setFirst} />
      <DateField text={last} today={report.today} change={setLast} />
      <button type="submit" className="secondary-button" disabled={!!error}>Показать</button>
      {error && <span role="alert">{error}</span>}
    </form>
  )
}

type PeriodProps = {
  common?: boolean
  title: string
  report: Dates & { today: string }
  params: string
  change: (value: string) => void
  reset?: () => void
}

export function Period({ title, report, params, change, reset, common }: PeriodProps) {
  const [open, setOpen] = useState(false)
  const [manual, setManual] = useState(false)
  const days = new URLSearchParams(params).get('days')
  const range = fullDate(report.from) + ' – ' + fullDate(report.to)
  const label = days ? presets[days] : range
  function apply(value: string) {
    setOpen(false)
    change(value)
  }
  return (
    <Popover open={open} onOpenChange={(value) => { setOpen(value); setManual(false) }}>
      <PopoverTrigger className="period-trigger" data-local={!!reset} aria-label={title + ', ' + label + (common ? (days ? ', ' + range : '') + ' МСК' : '')}>
        <CalendarDays size={16} />
        {common ? <span>{days ? label : 'Свой период'}<small>{range} · МСК</small></span> : label}
        <ChevronDown size={15} />
      </PopoverTrigger>
      <PopoverContent align="end" className="period-options" aria-label={title}>
        {common && <strong className="period-heading">Общий период · МСК</strong>}
        {!manual && reset && (
          <button className="period-reset" onClick={() => { setOpen(false); reset() }}>Вернуть общий период</button>
        )}
        {!manual && Object.entries(presets).map(([value, name]) => (
          <button key={value} aria-pressed={days === value} onClick={() => apply('days=' + value)}>
            {name}{days === value && <Check size={16} />}
          </button>
        ))}
        <button aria-expanded={manual} onClick={() => setManual(!manual)}>
          {manual ? 'К списку периодов' : 'Выбрать даты'} <CalendarDays size={16} />
        </button>
        {manual && <DateRange report={report} change={apply} />}
      </PopoverContent>
    </Popover>
  )
}

function Audience({ data, open, period }: { data: Activity; open: Open; period: PeriodProps }) {
  const reduced = useReducedMotion()
  const keys = Object.keys(series) as (keyof typeof series)[]
  return (
    <section className="card report-card">
      <header><h2><ChartNoAxesCombined />Аудитория</h2><Period {...period} /></header>
      <div className="report-counts">
        {keys.map((kind) => (
          <button key={kind} onClick={() => open({ kind })}>
            <span><i style={{ background: series[kind] }} />{labels[kind]}</span>
            <strong><CountUp to={data[kind]} /><ChevronRight size={16} /></strong>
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
                <Area key={kind} type="monotone" isAnimationActive={!reduced} animationBegin={0} animationDuration={650} animationEasing="ease-out"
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

function Revenue({ data, open, period }: { data: Payments; open: Open; period: PeriodProps }) {
  const id = useId()
  const reduced = useReducedMotion()
  const [highlight, setHighlight] = useState('')
  const active = data.methods.find((item) => item.name === highlight)
  const methods = data.methods.map((item, index) => ({
    ...item, fill: 'url(#' + id + '-' + index + ')',
    opacity: !active || active === item ? 1 : .35,
  }))
  return (
    <section className="card report-card">
      <header><h2><Wallet />Оплаты</h2><Period {...period} /></header>
      <div className="report-counts revenue">
        <button onClick={() => open({ kind: 'payments' })}>
          <span>Подтверждено</span>
          <strong><b className="currency-totals">{(!!data.rub || !data.usd) && <><CountUp to={data.rub} scale={100} /> ₽</>}
            {!!data.usd && <>{data.rub ? ' · ' : ''}<CountUp to={data.usd} scale={100} /> $</>}</b><ChevronRight size={16} /></strong>
        </button>
        <button onClick={() => open({ kind: 'payers' })}>
          <span>Плательщики</span>
          <strong><CountUp to={data.payers} /><ChevronRight size={16} /></strong>
        </button>
      </div>
      <div className="method-breakdown">
        <div className="payment-ring">
          {data.count > 0 && (
            <ResponsiveContainer width="100%" height="100%" minWidth={0}>
              <PieChart>
                <defs>
                  {methods.map((m, i) => (
                    <linearGradient key={m.name} id={id + '-' + i} x1="0" y1="0" x2="1" y2="1">
                      <stop stopColor={palette[m.name]} />
                      <stop offset="1" stopColor={palette[m.name]} stopOpacity={0.65} />
                    </linearGradient>
                  ))}
                </defs>
                <Pie data={methods} dataKey="count" nameKey="name" innerRadius="64%" outerRadius="94%"
                  cornerRadius={8} paddingAngle={methods.length > 1 ? 3 : 0} stroke="none"
                  startAngle={90} endAngle={-270} animationBegin={0} animationDuration={680} isAnimationActive={!reduced} animationEasing="ease-out"
                  onMouseEnter={(_, index) => setHighlight(methods[index].name)}
                  onMouseLeave={() => setHighlight('')}
                  onClick={(_, index) => open({ kind: 'payments', method: methods[index].name })} />
              </PieChart>
            </ResponsiveContainer>
          )}
          <button aria-label={'Все оплаты за период · ' + data.count} onClick={() => open({ kind: 'payments' })}>
            <strong key={active?.name || 'total'} style={{ color: active && palette[active.name] }}>
              {active ? Math.round(active.count / data.count * 100) + '%' : <CountUp to={data.count} />}
            </strong>
            {active ? active.count + ' из ' + data.count : 'Всего оплат'}
          </button>
        </div>
        <div className="method-list">
          {data.count === 0 ? <p>Подтверждённых оплат за этот период нет.</p> : methods.map((m) => (
            <button key={m.name} data-selected={active?.name === m.name}
              onMouseEnter={() => setHighlight(m.name)} onMouseLeave={() => setHighlight('')}
              onFocus={() => setHighlight(m.name)} onBlur={() => setHighlight('')}
              onClick={() => open({ kind: 'payments', method: m.name })}>
              <i style={{ background: palette[m.name] }} />{m.name}
              <strong><CountUp to={m.count} /></strong>
              <span><CountUp to={Math.round(m.count / data.count * 100)} />%</span>
              <div className="method-track" aria-hidden>
                <div style={{ width: m.count / data.count * 100 + '%', background: palette[m.name] }} />
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

function Details({ selection, dates }: { selection: Selection; dates: Dates }) {
  const { kind, method } = selection
  const { me } = useHub()
  const canOpen = me.permissions.includes('users.view')
  const [payment, view] = useState<ReceiptPayment>()
  const [payer, pick] = useState<{ id: number; name: string; page: number }>()
  const [page, setPage] = useState(0)
  const params = new URLSearchParams({ kind: payer ? 'payments' : kind, from: dates.from, to: dates.to, page: String(page) })
  if (payer) params.set('payer', String(payer.id))
  if (method) params.set('method', method)
  const query = useData<{ total: number; size: number; items: Detail[] }>(
    '/api/admin/analytics/details?' + params, 30000,
  )
  const data = query.data
  const pages = data ? Math.ceil(data.total / data.size) : 0
  const pagination = (pages > 1 || page > 0) && (
    <ListPagination page={page} pages={pages} onChange={setPage} />
  )
  if (payment) return (
    <DialogContent className="receipt-preview" aria-describedby={undefined}>
      <DialogTitle>
        <button className="receipt-return" onClick={() => view(undefined)}>
          <ArrowLeft size={17} />{payer?.name || method || labels[kind]}
        </button>
        Чек · {payment.productName}
      </DialogTitle>
      <ReceiptViewer payment={payment} />
    </DialogContent>
  )
  return (
    <DialogContent className="report-dialog" aria-describedby={undefined}>
      <div>
        {payer && <button className="receipt-return" onClick={() => { setPage(payer.page); pick(undefined) }}>
          <ArrowLeft size={16} />Плательщики
        </button>}
        <DialogTitle>{payer?.name || method || labels[kind]}{data && ' · ' + data.total}</DialogTitle>
        <small>{fullDate(dates.from)} – {fullDate(dates.to)} · МСК</small>
        {pagination}
      </div>
      {query.error ? <ErrorState retry={query.refetch} message={query.error.message} />
        : !data ? <div className="skeleton h-32" />
        : !data.items.length ? <p className="muted">За выбранный период записей нет.</p>
        : (
          <ul key={page} className="report-rows">
            {data.items.map((row, i) => {
              const name = row.name || (row.username ? '@' + row.username : 'ID ' + row.userId)
              const info = <>
                <UserAvatar id={row.userId} name={row.name || row.username} />
                <span>
                  <strong>{name}</strong>
                  {(row.name || row.username) && (
                    <small>{row.name && row.username && '@' + row.username + ' · '}ID {row.userId}</small>
                  )}
                </span>
              </>
              const multiple = (row.count ?? 0) > 1
              const clickable = multiple || !!row.payment
              const openPayment = () => {
                if (multiple) {
                  pick({ id: row.userId, name, page })
                  setPage(0)
                } else if (row.payment) view(row.payment)
              }
              const hint = multiple ? 'Все оплаты · ' + row.count : 'Открыть чек'
              return (
                <li key={row.userId + ':' + i}>
                  <div>
                    {canOpen ? <Link className="report-person" href={'/admin/users/' + row.userId + '?from=/admin'}
                      target="_blank" rel="noopener" title="Открыть профиль в новой вкладке">{info}</Link>
                      : <div className="report-person">{info}</div>}
                    {row.method && (clickable
                      ? <button className="report-method" onClick={openPayment} title={hint}>{row.method}</button>
                      : <small className="report-method">{row.method} · Чек недоступен</small>)}
                  </div>
                  <div>
                    {row.method && (clickable
                      ? <button className="report-amount" onClick={openPayment} title={hint}
                          aria-label={hint + ' · ' + sums(row)}>
                          <ReceiptText size={15} /><strong>{sums(row)}</strong>
                          {multiple && <span>×{row.count}</span>}
                        </button>
                      : <strong>{sums(row)}</strong>)}
                    <small>{new Date(row.at).toLocaleString('ru-RU', {
                      timeZone: 'Europe/Moscow', dateStyle: 'short', timeStyle: 'short',
                    })}</small>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      {pagination}
    </DialogContent>
  )
}

export function useReport(params: string, enabled = true) {
  const path = '/api/admin/analytics?' + params
  return useQuery({
    enabled, queryKey: [path], queryFn: ({ signal }) => api<Report>(path, { signal }), refetchOnWindowFocus: false,
    placeholderData: keepPreviousData, refetchInterval: 30000, staleTime: 30000,
  })
}

function Panel({ kind, common, revision }: { kind: 'audience' | 'payments'; common: string; revision: number }) {
  const [override, setOverride] = useState({ value: '', revision })
  const local = override.revision === revision ? override.value : ''
  const setLocal = (value: string) => setOverride({ value, revision })
  const [selection, select] = useState<Selection>()
  const params = local || common
  const report = useReport(params)
  const data = report.data
  if (!data) return report.error
    ? <ErrorState retry={report.refetch} message={report.error.message} />
    : <div className="skeleton h-64" />
  const period = {
    title: kind === 'audience' ? 'Период для аудитории' : 'Период для оплат',
    params, report: data,
    change: (value: string) => setLocal(value === common ? '' : value),
    reset: local ? () => setLocal('') : undefined,
  }
  return (
    <div className="report-panel" aria-busy={report.isPlaceholderData}>
      {kind === 'audience' && data.audience && <Audience data={data.audience} open={select} period={period} />}
      {kind === 'payments' && data.payments && <Revenue data={data.payments} open={select} period={period} />}
      <Dialog open={!!selection} onOpenChange={(open) => { if (!open) select(undefined) }}>
        {selection && <Details selection={selection} dates={data} />}
      </Dialog>
    </div>
  )
}

export function CrmReport({ periodSlot }: { periodSlot: HTMLDivElement | null }) {
  const [common, setCommon] = useState({ params: 'days=all', revision: 0 })
  const { params } = common
  const report = useReport(params)
  const data = report.data
  if (!data) return report.error
    ? <ErrorState retry={report.refetch} message={report.error.message} />
    : <div className="skeleton h-64" />
  return (
    <div className="crm-report">
      {periodSlot && createPortal(
        <Period common title="Общий период" report={data} params={params}
          change={(value) => setCommon({ params: value, revision: common.revision + 1 })} />,
        periodSlot,
      )}
      <div className="report-panels">
        {data.audience && <Panel kind="audience" common={params} revision={common.revision} />}
        {data.payments && <Panel kind="payments" common={params} revision={common.revision} />}
      </div>
    </div>
  )
}
