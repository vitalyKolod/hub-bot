'use client'
import { TelegramContact } from '@/components/telegram-contact'
import { type AuditActivity } from './audit-charts'
import { UserAvatar } from './user-avatar'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useQueryClient, useQuery, keepPreviousData } from '@tanstack/react-query'
import { Monitor, Bot, History, UserRound, UsersRound, ReceiptText, Layers3, KeyRound, Headphones, MonitorPlay, Mail, ShieldCheck, UserPlus, TriangleAlert } from 'lucide-react'
import { api } from '@/lib/api'
import { count, useHub } from '@/lib/data'
import { Heading } from './dashboard'
import { SearchBox, Choice } from './controls'
import { ErrorState, EmptyState } from './ui'
import Link from 'next/link'
import { TeamMark } from './team-mark'
import { ListPagination } from './list-pagination'
import { CountUp } from './count-up'
import { ProductIcon } from './subscription-card'
import type { Person } from './contact'
const AuditCharts = lazy(() => import('./audit-charts').then(m => ({ default: m.AuditCharts })))
type TeamRow = {
  id: string
  name: string
  memberPreview?: { id: number; name: string }[]
  count: number
  ownerId: number
  products: string[]
  createdAt: string
}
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
type Row = TeamRow | LogRow | (Person & { firstWebVisitAt?: string; hasWebVisit?: boolean })
type Kind = 'users' | 'teams' | 'logs'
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
  if ('ownerId' in r)
    return (
      <>
        <div className="identity">
          <TeamMark name={r.name} />
          <div>
            <strong>
              <Link className="person-name" href={'/admin/teams/' + r.id}>{r.name}</Link>
            </strong>
            <small className="team-members">
              {!!r.memberPreview?.length && (
                <span className="team-avatars">
                  {r.memberPreview.map(m => <UserAvatar key={m.id} size="small" id={m.id} name={m.name} />)}
                </span>
              )}
              {count(r.count, ['человек', 'человека', 'человек'])}
            </small>
          </div>
        </div>
        <div className="mini-mark">
          {r.products.length ? (
            r.products.map((p) => (
              <span key={p} title={p}>
                <ProductIcon id={p} />
              </span>
            ))
          ) : (
            <small>Нет подписок</small>
          )}
        </div>
      </>
    )
  return (
    <>
      <div className="identity">
        <UserAvatar id={r.telegramId} name={r.fio || r.username} />
        <div>
          <Link className="person-name" href={'/admin/users/' + r.telegramId}><strong>{r.fio || r.username || 'Пользователь'}</strong>{' '}
            {r.hasWebVisit || r.firstWebVisitAt
              ? <Monitor className="inline web-visit" size={15} aria-label="Заходил в веб-кабинет"><title>Заходил в веб-кабинет</title></Monitor>
              : <Bot className="inline bot-visit" size={15} aria-label="Вход в веб-кабинет не зафиксирован"><title>Вход в веб-кабинет не зафиксирован</title></Bot>}
          </Link>
          <small>ID {r.telegramId}</small>
        </div>
      </div>
      <div className="person-location">
        {r.city && <div>{r.city}</div>}
        {r.church && <small>{r.church}</small>}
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
  const [state, update] = useState(() => client.getQueryData<{ q: string; group: string; page: number; period?: string; slot?: string; actor?: string }>(['directory-filter', me.telegramId, kind])
    ?? { q: '', page: 0, group: 'all' })
  const { q, page, group, period = 'days=all', slot = '', actor = '' } = state
  function apply(patch: Partial<typeof state>) {
    const next = { ...state, page: 0, ...patch }
    if (patch.period !== undefined || patch.q !== undefined || patch.group !== undefined) next.slot = ''
    update(next)
  }
  const path =
    '/api/admin/directory?' +
    new URLSearchParams({
      kind, page: String(page),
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
    <main className={kind === 'logs' ? 'page audit-page' : 'page'}>
      <Heading tools={false} title={headings[kind]} />
      <div className="filters directory-filters">
        <SearchBox
          value={q}
          change={value => apply({ q: value })}
          label={
            kind === 'teams'
              ? 'Название, ID команды или администратора'
              : kind === 'users'
                ? 'ID, имя, ник, город или церковь'
                : 'Событие или ID'
          }
        />
        {kind === 'users' ? <Choice label="Пользователи" value={group} change={group => apply({ group })}
          options={{ all: 'Зарегистрированные', with: 'С командой', without: 'Без команды', incomplete: 'Регистрация не завершена' }} /> : (
          <Choice
            icon={kind === 'logs' ? type => <LogIcon type={type} /> : undefined}
            label={kind === 'logs' ? 'Категория события' : 'Подписки команд'}
            options={kind === 'logs' ? groups : { all: 'Все команды', active: 'С подпиской', empty: 'Без подписок' }}
            value={group}
            change={group => apply({ group })}
          />
        )}
      </div>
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
            {(kind !== 'logs' || pages > 1 || page > 0) && pagination}
          </div>
          {!data.items.length ? (
            kind === 'logs' && !q && group === 'all' && !actor && !slot && period === 'days=all'
              ? <EmptyState title="Событий пока нет" description="Здесь появятся записи о действиях в ХАБе." />
              : <EmptyState title="Ничего не найдено" />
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
                <time>
                  {new Date(r.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short', ...(kind === 'logs' && { timeZone: 'Europe/Moscow' }) })}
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
