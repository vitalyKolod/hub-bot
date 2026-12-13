'use client'
import { UserAvatar } from './user-avatar'
import { useState } from 'react'
import { useQueryClient, useQuery, keepPreviousData } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, ExternalLink, History, UserRound, UsersRound, ReceiptText, Layers3, KeyRound, Headphones, MonitorPlay, Mail, ShieldCheck, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { useHub } from '@/lib/data'
import { Heading } from './dashboard'
import { SearchBox, Choice } from './controls'
import { ErrorState, EmptyState } from './ui'
import Link from 'next/link'
import { TeamMark } from './team-mark'
import { CountUp } from './count-up'
import { ProductIcon } from './subscription-card'
import type { Person } from './contact'
type TeamRow = {
  id: string
  name: string
  owner?: string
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
type Row = TeamRow | LogRow | Person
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
  access: KeyRound, support: Headphones, propresenter: MonitorPlay, yandex360: Mail, admin: ShieldCheck,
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
              {r.name} · {r.count}
            </strong>
            <small>
              <UserAvatar size="small" id={r.ownerId} name={r.owner || 'Владелец'} />
              {r.owner || 'Владелец'} · {r.ownerId}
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
        <Link className="secondary-button" href={'/admin/teams/' + r.id}><UsersRound size={16} />Управлять</Link>
      </>
    )
  return (
    <>
      <div className="identity">
        <UserAvatar id={r.telegramId} name={r.fio || r.username} />
        <div>
          <Link className="person-name" href={'/admin/users/' + r.telegramId}><strong>{r.fio || r.username || 'Пользователь'}</strong></Link>
          <small>ID {r.telegramId}</small>
        </div>
      </div>
      <div className="person-location">
        {r.city && <div>{r.city}</div>}
        {r.church && <small>{r.church}</small>}
      </div>
      <div className="actions user-actions">
        <a
          className="textlink"
          title={r.username ? '@' + r.username : 'Telegram'}
          target="_blank"
          rel="noreferrer"
          href={
            r.username ? 'https://t.me/' + encodeURIComponent(r.username) : 'tg://user?id=' + r.telegramId
          }
        >
          <span>{r.username ? '@' + r.username : 'Telegram'}</span>
          <ExternalLink size={13} />
        </a>
        <Link href={'/admin/users/' + r.telegramId} className="icon-btn" title="Профиль"
          aria-label={'Профиль · ' + (r.fio || r.username || r.telegramId)}>
          <UserRound size={18} />
        </Link>
      </div>
    </>
  )
}
export function Directory({ kind }: { kind: Kind }) {
  const { me } = useHub()
  const client = useQueryClient()
  const key = ['directory-filter', me.telegramId, kind]
  const [state, update] = useState(() => client.getQueryData<{ q: string; group: string; page: number }>(key)
    ?? { q: '', page: 0, group: 'all' })
  const { q, page, group } = state
  function apply(patch: Partial<typeof state>) {
    const next = { ...state, page: 0, ...patch }
    client.setQueryData(key, next)
    update(next)
  }
  const path =
    '/api/admin/directory?' +
    new URLSearchParams({ kind, page: String(page), q, group: group === 'all' ? '' : group })
  const query = useQuery({
    queryKey: [path],
    queryFn: ({ signal }) => api<{ items: Row[]; size: number; total: number }>(path, { signal }),
    staleTime: 15000, refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
    refetchInterval: 30000,
  })
  const data = query.data,
    pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1
  return (
    <main className="page">
      <Heading tools={false} title={headings[kind]} />
      <div className="filters directory-filters">
        <SearchBox
          value={q}
          change={value => apply({ q: value })}
          label={
            kind === 'teams'
              ? 'Название, ID команды или владельца'
              : kind === 'users'
                ? 'Имя, ник, город или церковь'
                : 'Событие, ID пользователя, команды или платежа'
          }
        />
        <Choice
            label={kind === 'logs' ? 'Категория события' : kind === 'teams' ? 'Подписки команд' : 'Ник в Telegram'}
            options={kind === 'logs' ? groups : kind === 'teams'
              ? { all: 'Все команды', active: 'С подпиской', empty: 'Без подписок' }
              : { all: 'Все пользователи', username: 'С ником', missing: 'Без ника' }}
            value={group}
            change={(v) => {
              apply({ group: v })
            }}
          />
      </div>
      {query.error ? (
        <ErrorState retry={query.refetch} message={query.error.message} />
      ) : !data ? (
        <div className="skeleton h-60" />
      ) : (
        <section className="card panel directory" data-kind={kind} aria-busy={query.isPlaceholderData}>
          <div className="between">
            <strong>
              {kind === 'users' ? 'Регистрации' : headings[kind]} · <CountUp to={data.total} />
            </strong>
            <div className="actions">
              <button
                className="icon-btn"
                aria-label="Предыдущая страница"
                disabled={!page}
                onClick={() => apply({ page: page - 1 })}
              >
                <ChevronLeft size={17} />
              </button>
              {page + 1} / {pages}
              <button
                className="icon-btn"
                aria-label="Следующая страница"
                disabled={page + 1 >= pages}
                onClick={() => apply({ page: page + 1 })}
              >
                <ChevronRight size={17} />
              </button>
            </div>
          </div>
          {!data.items.length ? (
            <EmptyState title="Ничего не найдено" />
          ) : (
            data.items.map((r) => (
              <article key={'_id' in r ? r._id : 'telegramId' in r ? r.telegramId : r.id}>
                <Details row={r} />
                <time>
                  {new Date(r.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}
                </time>
              </article>
            ))
          )}
        </section>
      )}
    </main>
  )
}
