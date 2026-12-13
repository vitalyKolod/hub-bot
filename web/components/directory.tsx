'use client'
import { UserAvatar } from './user-avatar'
import { useEffect, useState } from 'react'
import { useQuery, keepPreviousData } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight, ExternalLink, History, UserRound, UsersRound, ReceiptText, Layers3, KeyRound, Headphones, MonitorPlay, Mail, ShieldCheck, UserPlus } from 'lucide-react'
import { api } from '@/lib/api'
import { useHub, teamInitials } from '@/lib/data'
import { Heading } from './dashboard'
import { SearchBox, Choice } from './controls'
import { ErrorState, EmptyState } from './ui'
import { FlowButton } from './flow'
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
            <FlowButton label="Профиль" entry="userCard" teamId={String(r.targetUserId)} secondary />
          )}
          {r.targetTeamId && me.permissions.includes('teams.view') && (
            <FlowButton label="Команда" entry="teamCard" teamId={r.targetTeamId} secondary />
          )}
        </div>
      </>
    )
  if ('ownerId' in r)
    return (
      <>
        <div className="identity">
          <span className="avatar team-initials" aria-hidden>{teamInitials(r.name)}</span>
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
        <FlowButton label="Управлять" entry="teamCard" teamId={r.id} secondary />
      </>
    )
  return (
    <>
      <div className="identity">
        <UserAvatar id={r.telegramId} name={r.fio || r.username} />
        <div>
          <strong>{r.fio || r.username || 'Пользователь'}</strong>
          <small>ID {r.telegramId}</small>
        </div>
      </div>
      <div>
        <div>{r.city || 'Город не указан'}</div>
        <small>{r.church}</small>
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
        <FlowButton
          label="Профиль"
          teamId={String(r.telegramId)}
          entry="userCard"
          trigger={
            <button className="icon-btn" title="Профиль" aria-label={'Профиль · ' + (r.fio || r.username || r.telegramId)}>
              <UserRound size={18} />
            </button>
          }
        />
      </div>
    </>
  )
}
export function Directory({ kind }: { kind: Kind }) {
  const [raw, setRaw] = useState(''),
    [q, set] = useState(''),
    [page, move] = useState(0),
    [group, filter] = useState('all')
  useEffect(() => {
    const timer = setTimeout(() => {
      set(raw.trim())
      move(0)
    }, 260)
    return () => clearTimeout(timer)
  }, [raw])
  const path =
    '/api/admin/directory?' +
    new URLSearchParams({ kind, page: String(page), q, group: group === 'all' ? '' : group })
  const query = useQuery({
    queryKey: [path],
    queryFn: () => api<{ items: Row[]; size: number; total: number }>(path),
    placeholderData: keepPreviousData,
    refetchInterval: 30000,
  })
  const data = query.data,
    pages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1
  return (
    <main className="page">
      <Heading tools={false} title={headings[kind]} />
      <div className="filters">
        <SearchBox
          value={raw}
          change={setRaw}
          label={
            kind === 'teams'
              ? 'Название, ID команды или владельца'
              : kind === 'users'
                ? 'Имя, Telegram, город или церковь'
                : 'Событие, ID пользователя, команды или платежа'
          }
        />
        {kind === 'logs' && (
          <Choice
            label="Категория события"
            options={groups}
            value={group}
            change={(v) => {
              filter(v)
              move(0)
            }}
          />
        )}
      </div>
      {query.error ? (
        <ErrorState retry={query.refetch} message={query.error.message} />
      ) : !data ? (
        <div className="skeleton h-60" />
      ) : (
        <section className="card panel directory">
          <div className="between">
            <strong>
              {kind === 'users' ? 'Регистрации' : headings[kind]} · {data.total}
            </strong>
            <div className="actions">
              <button
                className="icon-btn"
                aria-label="Предыдущая страница"
                disabled={!page || query.isFetching}
                onClick={() => move(page - 1)}
              >
                <ChevronLeft size={17} />
              </button>
              {page + 1} / {pages}
              <button
                className="icon-btn"
                aria-label="Следующая страница"
                disabled={page + 1 >= pages || query.isFetching}
                onClick={() => move(page + 1)}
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
