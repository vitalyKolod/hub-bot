'use client'
import { RegistrationFilter } from './registration-filter'
import { activityLabel, moscowDate } from '@/lib/user-dates'
import { TelegramContact } from '@/components/telegram-contact'
import { type AuditActivity } from './audit-charts'
import { UserAvatar } from './user-avatar'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQueryClient, useQuery, keepPreviousData } from '@tanstack/react-query'
import { WebVisitIcon } from './web-visit-icon'
import { X, Bot, Monitor, CalendarDays, Clock3, CalendarArrowDown, CalendarArrowUp, ArrowDownAZ, ArrowDownZA, History, UserRound, UsersRound, ReceiptText, Layers3, KeyRound, Headphones, MonitorPlay, Mail, ShieldCheck, UserPlus, TriangleAlert } from 'lucide-react'
import { api } from '@/lib/api'
import { useHub } from '@/lib/data'
import { Heading } from './dashboard'
import { SearchBox, Choice } from './controls'
import { ErrorState, EmptyState } from './ui'
import Link from 'next/link'
import { TeamDetails, type TeamRow } from './team-details'
import { ListPagination } from './list-pagination'
import { CountUp } from './count-up'
import type { Person } from './contact'
const AuditCharts = lazy(() => import('./audit-charts').then(m => ({ default: m.AuditCharts })))
type LogRow = {
  _id: string
  type: string
  title: string
  actor?: string
  actorType: string
  actorTelegramId?: number
  target?: string
  targetUserId?: number
  targetTeamId?: string
  targetPaymentId?: string
  createdAt: string
}
type Row = TeamRow | LogRow | (Person & { firstWebVisitAt?: string; hasWebVisit?: boolean; lastWebVisitAt?: string; lastBotActivityAt?: string })
type Kind = 'users' | 'teams' | 'logs'
const channels = [
  ['all', 'Все', null], ['bot', 'Только бот', Bot], ['web', 'Платформа', Monitor],
] as const
const orders = { newest: 'Сначала новые', oldest: 'Сначала старые', az: 'От А до Я', za: 'От Я до А' }
const orderIcons = { newest: CalendarArrowDown, oldest: CalendarArrowUp, az: ArrowDownAZ, za: ArrowDownZA }
const userGroups = { all: 'Зарегистрированные', with: 'С командой', without: 'Без команды', incomplete: 'Регистрация не завершена' }

function orderIcon(value: string) {
  const Icon = orderIcons[value as keyof typeof orders]
  return <Icon size={17} />
}

const headings = { users: 'Пользователи', teams: 'Команды', logs: 'Логи' }
const groups = {
  all: 'Все события',
  user: 'Регистрации и профиль',
  team: 'Команды',
  payment: 'Заказы и платежи',
  subscription: 'Подписки',
  access: 'Доступ',
  support: 'Поддержка',
  propresenter: 'ProPresenter',
  yandex360: 'Яндекс 360',
  admin: 'Администраторы',
  errors: 'Ошибки',
}
const eventIcons: Record<string, typeof History> = {
  user: UserRound, team: UsersRound, payment: ReceiptText, subscription: Layers3,
  access: KeyRound, support: Headphones, propresenter: MonitorPlay, yandex360: Mail, admin: ShieldCheck, errors: TriangleAlert,
}
function LogIcon({ type }: { type: string }) {
  const Icon = type === 'user.registered' ? UserPlus : eventIcons[type.split('.')[0]] ?? History
  return <Icon size={20} className="shrink-0" aria-hidden />
}
function Details({ row: r }: { row: Row }) {
  const { me } = useHub()
  if ('title' in r)
    return (
      <>
        <div className="identity">
          <LogIcon type={r.type} />
          <div>
            <strong>{r.title}</strong>
            <small>
              {r.actorTelegramId && <UserAvatar size="small" id={r.actorTelegramId} name={r.actor || 'Пользователь'} />}
              {r.actor || { user: 'Пользователь', admin: 'Администратор', system: 'Система' }[r.actorType]}{' '}
              {r.actorTelegramId}
            </small>
          </div>
        </div>
        <div className="log-subject">
          {r.targetUserId && <UserAvatar size="small" id={r.targetUserId} name={r.target || 'Пользователь'} />}
          {r.target || r.targetUserId || 'Событие ХАБ'}
          {r.targetPaymentId && <small>Платёж {r.targetPaymentId}</small>}
          {r.targetTeamId && <small>Команда {r.targetTeamId}</small>}
        </div>
        <div className="actions">
          {r.targetUserId && me.permissions.includes('users.view') && (
            <Link className="secondary-button" href={'/admin/users/' + r.targetUserId + '?from=/admin/logs'}>Профиль</Link>
          )}
          {r.targetTeamId && me.permissions.includes('teams.view') && (
            <Link className="secondary-button" href={'/admin/teams/' + r.targetTeamId + '?from=/admin/logs'}>Команда</Link>
          )}
        </div>
      </>
    )
  if ('ownerId' in r) return <TeamDetails row={r}/>
  const web = !!(r.hasWebVisit || r.firstWebVisitAt)
  const last = web ? r.lastWebVisitAt : r.lastBotActivityAt
  return (
    <>
      <div className="identity">
        <UserAvatar id={r.telegramId} name={r.fio || r.username} />
        <div>
          <Link className="person-name" title={r.fio || r.username} href={'/admin/users/' + r.telegramId}><strong>{r.fio || r.username || 'Пользователь'}</strong>
            <WebVisitIcon visited={web} />
          </Link>
          <small>ID {r.telegramId}</small>
        </div>
      </div>
      <div className="person-location">
        {r.city && <div>{r.city}</div>}
        {r.church && <small>{r.church}</small>}
      </div>
      <div className="last-visit" title={web ? 'Вход на платформу' : 'Активность в боте'}>
        <Clock3 size={14} aria-label={web ? 'Вход на платформу' : 'Активность в боте'} />
        <small>{web ? 'Вход на платформу' : 'Активность в боте'}</small>
        {last ? activityLabel(last) : 'Нет данных'}
      </div>
      <div className="actions user-actions">
        <TelegramContact id={r.telegramId} username={r.username} />
      </div>
    </>
  )
}
export function Directory({ kind }: { kind: Kind }) {
  const { me } = useHub()
  const client = useQueryClient()
  const [state, update] = useState(() => client.getQueryData<{ registered?: string; channel?: string; order?: keyof typeof orders; q: string; group: string; page: number; period?: string; slot?: string; actor?: string }>(['directory-filter', me.telegramId, kind])
    ?? { q: '', page: 0, group: 'all' })
  const { registered = '', channel = 'all', order = 'newest', q, page, group, period = 'days=all', slot = '', actor = '' } = state
  function apply(patch: Partial<typeof state>) {
    const next = { ...state, page: 0, ...patch }
    if (patch.period !== undefined || patch.q !== undefined || patch.group !== undefined) next.slot = ''
    update(next)
  }
  const path =
    '/api/admin/directory?' +
    new URLSearchParams({
      kind, page: String(page),
      ...(kind === 'users' && { channel, order, ...(registered && { registered }) }),
      ...(kind === 'logs' && { ...Object.fromEntries(new URLSearchParams(period)), actor, slot }),
      q: kind === 'users' ? q.trim().replace(/^(?:telegram\s+)?id\s*:?\s*(?=\d{1,15}$)/i, '') : q,
      group: group === 'all' ? '' : group,
    })
  const query = useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api<{ items: Row[]; size: number; total: number; activity?: AuditActivity }>(path, { signal }),
    staleTime: 15000, refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    refetchInterval: 30000,
  })
  const data = query.data,
    pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1
  const list = useRef<HTMLElement>(null)
  if (kind !== 'logs' && data && !query.isPlaceholderData && !query.isFetching && page >= pages)
    update({ ...state, page: pages - 1 })
  useEffect(() => {
    client.setQueryData(['directory-filter', me.telegramId, kind], state)
  }, [client, me.telegramId, kind, state])
  const returnKey = 'directory-return:' + me.telegramId + ':' + kind
  useEffect(() => {
    if (kind === 'logs' || !data || query.isPlaceholderData) return
    const id = sessionStorage.getItem(returnKey)
    if (!id) return
    const rows = Array.from(list.current?.querySelectorAll('article') ?? [])
    const [selected, nearby] = id.split(':')
    const row = rows.find(el => el.dataset.record === selected) ?? rows.find(el => el.dataset.record === nearby)
    if (!row) {
      if (!query.isFetching) sessionStorage.removeItem(returnKey)
      return
    }
    const frame = requestAnimationFrame(() => {
      sessionStorage.removeItem(returnKey)
      row.scrollIntoView({ block: 'center', behavior: 'instant' })
      row.querySelector('a')?.focus({ preventScroll: true })
      if (row.dataset.record === selected) row.classList.add('returned-row')
    })
    return () => cancelAnimationFrame(frame)
  }, [kind, returnKey, data, query.isPlaceholderData, query.isFetching])
  function changePage(page: number) {
    apply({ page })
    list.current?.scrollIntoView({ block: 'start' })
  }
  const pagination = <ListPagination page={page} pages={pages} onChange={changePage} />
  return (
    <main className={kind === 'logs' ? 'page audit-page' : kind === 'users' ? 'page users-page' : 'page'}>
      <Heading tools={false} title={headings[kind]} />
      <div className="filters directory-filters" data-kind={kind}>
        <SearchBox
          value={q}
          change={value => apply({ q: value })}
          label={
            kind === 'teams'
              ? 'Название, ID команды или администратора'
              : kind === 'users'
                ? 'Поиск пользователей'
                : 'Событие или ID'
          }
        />
        {kind === 'users' ? <>
          <div className="visit-selector" role="group" aria-label="Посещение платформы">
            {channels.map(([id, label, Icon]) => (
              <button key={id} aria-label={label} title={label} aria-pressed={channel === id}
                onClick={() => apply({ channel: id })}>
                {Icon && <Icon size={17} />}
                <span>{id === 'bot' ? 'Бот' : label}</span>
              </button>
            ))}
          </div>
          <RegistrationFilter value={registered} change={registered => apply({ registered })} />
          <Choice label="Сортировка" value={order} options={orders} change={order => apply({ order: order as keyof typeof orders })}
            trigger={<span className="user-sort" title={orders[order]}>
              {orderIcon(order)}<span>{orders[order]}</span>
            </span>} icon={orderIcon} />
          <Choice label="Пользователи" value={group} change={group => apply({ group })}
            options={userGroups} trigger={<span className="user-group">
              {group === 'incomplete' ? 'Не завершили' : userGroups[group as keyof typeof userGroups]}
            </span>} />
        </> : (
          <Choice
            icon={kind === 'logs' ? type => <LogIcon type={type} /> : undefined}
            label={kind === 'logs' ? 'Категория события' : 'Подписки команд'}
            options={kind === 'logs' ? groups : { all: 'Все команды', active: 'С подпиской', empty: 'Без подписок' }}
            value={group}
            change={group => apply({ group })}
          />
        )}
      </div>
      {kind === 'users' && registered && <button className="registration-chip" aria-label="Сбросить дату регистрации" onClick={() => apply({ registered: '' })}>
        Регистрация · {registered.split('-').reverse().join('.')} <X size={16} />
      </button>}
      {kind === 'logs' && data?.activity && <Suspense fallback={<div className="skeleton h-60" />}><AuditCharts data={data.activity} period={period} actor={actor}
        slot={slot} change={apply} group={group} busy={query.isPlaceholderData} /></Suspense>}
      {query.error ? (
        <ErrorState retry={query.refetch} message={query.error.message} />
      ) : !data ? (
        <div className="skeleton h-60" />
      ) : (
        <section ref={list} className="card panel directory" data-kind={kind} aria-busy={query.isPlaceholderData}>
          <div className="between">
            <strong>
              {kind === 'users' ? 'Регистрации' : headings[kind]} · <CountUp to={data.total} />
            </strong>
            {(kind === 'teams' || pages > 1 || page > 0) && pagination}
          </div>
          {kind === 'users' && !!data.items.length && <div className="user-columns" aria-hidden="true">
            <span>Пользователь</span><span>Город и церковь</span><span>Регистрация</span>
            <span>Последняя активность</span><span>Telegram</span>
          </div>}
          {!data.items.length ? (
            kind === 'logs' && !q && group === 'all' && !actor && !slot && period === 'days=all'
              ? <EmptyState art="events" title="Событий пока нет" description="Здесь появятся записи о действиях в ХАБе." />
              : <EmptyState art="search" title="Ничего не найдено" />
          ) : (
            data.items.map((r) => {
              const id = String('telegramId' in r ? r.telegramId : 'ownerId' in r ? r.id : r._id)
              return <article key={id} data-record={id}
                onAnimationEnd={event => {
                  if (event.animationName === 'directory-return') event.currentTarget.classList.remove('returned-row')
                }}
                onClickCapture={event => {
                  if (kind !== 'logs' && (event.target as Element).closest('a[href^="/admin/"]') && !event.metaKey && !event.ctrlKey)
                  {
                    const row = event.currentTarget
                    const nearby = row.nextElementSibling?.getAttribute('data-record') || row.previousElementSibling?.getAttribute('data-record')
                    sessionStorage.setItem(returnKey, nearby ? id + ':' + nearby : id)
                  }
                }}>
                <Details row={r} />
                <time title={kind === 'users' ? 'Регистрация' : undefined}>
                  {kind === 'users' && <><CalendarDays size={14} aria-label="Регистрация" /><small>Регистрация</small></>}
                  {kind === 'users' ? moscowDate.format(new Date(r.createdAt)) : new Date(r.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short', ...(kind === 'logs' && { timeZone: 'Europe/Moscow' }) })}
                </time>
              </article>
            })
          )}
          {(pages > 1 || page > 0) && pagination}
        </section>
      )}
    </main>
  )
}
