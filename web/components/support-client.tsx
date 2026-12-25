import { WebVisitIcon } from './web-visit-icon'
import { TelegramContact } from '@/components/telegram-contact'
import { useEffect, useRef, useState } from 'react'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { supportNavigation } from '@/lib/support-navigation'
import { ChevronRight, Crown, History, ReceiptText, UsersRound } from 'lucide-react'
import { useData, useHub } from '@/lib/data'
import type { Conversation } from '@/lib/types'
import { CopyId, FlowButton } from './flow'
import { UserAvatar } from './user-avatar'
import { ProductIcon, ProductLogo } from './subscription-card'

type Context = {
  hasWebVisit: boolean
  historyCount: number
  previous: (Conversation & { preview?: string }) | null
  teams?: {
    id: string
    name: string
    count: number
    members?: { id: number; name: string; owner: boolean }[]
    subscriptions?: { productId: string; productName: string; expiresAt: string }[]
  }[]
  purchases?: { id: string; productId: string; productName: string; date: string; amount: number; currency: string; renewal: boolean }[]
}
const day = (value: string) => new Date(value).toLocaleDateString('ru-RU')

type Topic = (ticket: Conversation) => string

function ClientName({ name, visited, children }: { name: string; visited?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  function cancel() {
    window.clearTimeout(timer.current)
    timer.current = undefined
  }
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return <Dialog open={open} onOpenChange={value => { cancel(); setOpen(value) }}>
    <DialogTrigger className="client-name" aria-label={'Открыть профиль · ' + name}
      onPointerMove={event => {
        if (!open && event.pointerType === 'mouse' && timer.current === undefined)
          timer.current = window.setTimeout(() => setOpen(true), 500)
      }}
      onPointerLeave={cancel} onPointerDown={cancel}>
      {name}{visited !== undefined && <> <WebVisitIcon visited={visited} /></>}
    </DialogTrigger>
    <DialogContent className="client-modal" aria-describedby={undefined}>
      <DialogTitle>Профиль клиента</DialogTitle>
      {children}
    </DialogContent>
  </Dialog>
}

function HistoryList({ path, topic, older }: { path: string; topic: Topic; older: (id: string) => string }) {
  const { data, isLoading, refetch } = useData<Conversation[]>('/api' + path + '/history', 60000)
  if (isLoading) return <div className="skeleton h-24" />
  if (!data) return <button className="textlink" onClick={() => refetch()}>Загрузить историю ещё раз</button>
  return <div className="client-history-list">
    {data.map(item => <Link key={item.id} className="between" href={older(item.id)}>
      <div><strong title={topic(item)}>{topic(item)}</strong>
        <small>{day(item.createdAt)} · {item.status === 'closed' ? 'Закрыто' : 'Открыто'}</small>
      </div>
      <ChevronRight size={16} />
    </Link>)}
  </div>
}

type ClientTeam = NonNullable<Context['teams']>[number]

function TeamSubscriptions({ team }: { team: ClientTeam }) {
  return <>
    {team.subscriptions?.length === 0 && <small>Нет активных подписок</small>}
    {!!team.subscriptions?.length && <div className="client-subs">
      {team.subscriptions.map(s => <div className="client-sub" key={s.productId} title={s.productName}>
        <ProductLogo id={s.productId} fallback={<span>{s.productName}</span>} />
        <span className="sr-only">{s.productName}</span>
        <small>до {day(s.expiresAt)}</small>
      </div>)}
    </div>}
  </>
}

function TeamMembers({ team }: { team: ClientTeam }) {
  return team.members ? <ul className="client-members">
    {team.members.map(m => <li key={m.id}><span title={m.name}>{m.name}</span>
      {m.owner && <Crown size={15} aria-label="Администратор команды" />}
    </li>)}
  </ul> : <small>Участников · {team.count}</small>
}

function TeamPreview({ team }: { team: ClientTeam }) {
  return <Dialog>
    <DialogTrigger className="client-team text-left" aria-label={'Открыть команду «' + team.name + '»'}>
      <span className="between"><strong>{team.name}</strong><ChevronRight size={16} /></span>
      <TeamMembers team={team} />
      <TeamSubscriptions team={team} />
    </DialogTrigger>
    <DialogContent className="client-modal" aria-describedby={undefined}>
      <DialogTitle>{team.name}</DialogTitle>
      <small>Участников · {team.count}</small>
      {team.members?.map(member => <div key={member.id} className="between">
        <strong>{member.name}</strong>
        <small>{member.owner ? 'Администратор' : 'Участник'}</small>
      </div>)}
      <TeamSubscriptions team={team} />
    </DialogContent>
  </Dialog>
}

export function SupportClient({ ticket, topic }: { ticket: Conversation; topic: Topic }) {
  const { me } = useHub()
  const person = me.permissions.includes('support.view') ? ticket.person : undefined
  const path = '/admin/support/' + ticket.id
  const { current, older } = supportNavigation(ticket.id, useSearchParams().get('via'))
  const from = '?from=' + encodeURIComponent(current)
  const { data, isLoading, refetch } = useData<Context>('/api' + path + '/context', 60000)
  const previous = data?.previous
  return (
    <aside id="client-info" aria-label="Клиент" className="card panel client-info">
      {person ? (
        <div className="client-identity">
          <UserAvatar scope={'/api' + path + '/avatars/' + ticket.userId} id={person.telegramId} name={person.fio || person.username} />
          <div className="client-details">
            <div className="client-title">
              <ClientName visited={data?.hasWebVisit} name={person.fio || person.username || 'Пользователь ХАБ'}>
                {me.permissions.includes('users.edit') ? <FlowButton inline context={from} entry="userCard" label="Профиль" teamId={String(ticket.userId)} /> :
                  <div className="stack">
                    <strong>{person.fio || person.username || 'Пользователь ХАБ'}</strong>
                    <CopyId value={String(ticket.userId)} />
                    {person.city && <span>Город · {person.city}</span>}
                    {person.church && <span>Церковь · {person.church}</span>}
                    {person.createdAt && <span>В ХАБ с {day(person.createdAt)}</span>}
                    <TelegramContact ticket={ticket.id} id={ticket.userId} username={person.username} />
                    {data?.teams?.map(team => <TeamPreview key={team.id} team={team} />)}
                  </div>}
              </ClientName>
              <CopyId value={String(ticket.userId)} />
            </div>
            <small>{[person.city, person.church].filter(Boolean).join(' · ')}</small>
            <div className="client-meta">
              {person.createdAt && <small>В ХАБ с {day(person.createdAt)}</small>}
              <TelegramContact ticket={ticket.id} id={ticket.userId} username={person.username} />
            </div>
          </div>
        </div>
      ) : <CopyId value={String(ticket.userId)} />}
      {isLoading ? <div className="skeleton h-24" /> : !data ?
        <button className="textlink" onClick={() => refetch()}>Загрузить сводку ещё раз</button> : <>
        <section>
          {previous ? <>
            <Dialog>
              <DialogTrigger className="history-heading" aria-label={'Все прошлые обращения · ' + data.historyCount}>
                <History />История обращений <b>{data.historyCount}</b><ChevronRight />
              </DialogTrigger>
              <DialogContent className="client-modal" aria-describedby={undefined}>
                <DialogTitle>История обращений · {data.historyCount}</DialogTitle>
                <HistoryList path={path} topic={topic} older={older} />
              </DialogContent>
            </Dialog>
            <Link className="client-previous" href={older(previous.id)}>
              <span className="between"><strong title={topic(previous)}>{topic(previous)}</strong><small>{day(previous.createdAt)}</small></span>
              {previous.preview && <span className="history-preview">{previous.preview}</span>}
            </Link>
          </> : <small>Это первое обращение</small>}
        </section>
        {data.teams && <section>
          <h3><UsersRound />{data.teams.some(t => t.subscriptions) ? 'Команды и подписки' : 'Команды'}{data.teams.length > 1 && <span className="team-total">{data.teams.length}</span>}</h3>
          {!data.teams.length && <small>Нет активных команд</small>}
          {data.teams.map(team => !me.permissions.includes('teams.view') ? <TeamPreview key={team.id} team={team} /> : <Link key={team.id} className="client-team"
            href={'/admin/teams/' + team.id + from} aria-label={'Открыть команду «' + team.name + '»'}>
            <div className="between"><strong title={team.name}>{team.name}</strong><ChevronRight size={16} /></div>
            <TeamMembers team={team} />
            <TeamSubscriptions team={team} />
          </Link>)}
        </section>}
        {data.purchases && <section>
          <h3><ReceiptText />Последние покупки</h3>
          {!data.purchases.length && <small>Нет подтверждённых покупок</small>}
          {data.purchases.map(p => <div className="client-purchase" key={p.id} title={p.productName}>
            <ProductIcon id={p.productId} />
            <small><span className="sr-only">{p.productName} · </span>{day(p.date)}{p.renewal && ' · Продление'}</small>
            <strong>{p.amount.toLocaleString('ru-RU')} {p.currency === 'rub' ? '₽' : '$'}</strong>
          </div>)}
        </section>}
      </>}
    </aside>
  )
}
