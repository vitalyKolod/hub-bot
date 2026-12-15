import Link from 'next/link'
import { ChevronRight, ExternalLink, History, ReceiptText, UsersRound } from 'lucide-react'
import { useData, useHub } from '@/lib/data'
import type { Conversation } from '@/lib/types'
import { CopyId } from './flow'
import { UserAvatar } from './user-avatar'
import { ProductLogo } from './subscription-card'

type Context = {
  previous: (Conversation & { preview?: string }) | null
  teams?: {
    id: string
    name: string
    count: number
    members?: { id: number; name: string; owner: boolean }[]
    subscriptions?: { productId: string; productName: string; expiresAt: string }[]
  }[]
  purchases?: { id: string; productName: string; date: string; amount: number; currency: string; renewal: boolean }[]
}
const day = (value: string) => new Date(value).toLocaleDateString('ru-RU')

export function SupportClient({ ticket, topic }: { ticket: Conversation; topic: (t: Conversation) => string }) {
  const { me } = useHub()
  const person = me.permissions.includes('users.view') ? ticket.person : undefined
  const path = '/admin/support/' + ticket.id
  const from = '?from=' + encodeURIComponent(path)
  const { data, isLoading, refetch } = useData<Context>('/api' + path + '/context', 60000)
  const previous = data?.previous
  return (
    <aside id="client-info" aria-label="Клиент" className="card panel client-info">
      <div className="between">
        <h2>Клиент</h2>
        <CopyId value={String(ticket.userId)} />
      </div>
      {person && <>
        <div className="client-identity">
          <UserAvatar id={person.telegramId} name={person.fio || person.username} />
          <div>
            <strong>{person.fio || person.username || 'Пользователь ХАБ'}</strong>
            <small>{[person.city, person.church].filter(Boolean).join(' · ')}</small>
            {person.createdAt && <small>В ХАБ с {day(person.createdAt)}</small>}
          </div>
        </div>
        <div className="actions">
          <Link className="secondary-button" href={'/admin/users/' + ticket.userId + from}>Профиль</Link>
          <a className="textlink" target="_blank" rel="noreferrer"
            href={person.username ? 'https://t.me/' + encodeURIComponent(person.username) : 'tg://user?id=' + ticket.userId}>
            {person.username ? '@' + person.username : 'Telegram'} <ExternalLink size={13} />
          </a>
        </div>
      </>}
      {isLoading ? <div className="skeleton h-24" /> : !data ?
        <button className="textlink" onClick={() => refetch()}>Загрузить сводку ещё раз</button> : <>
        <section>
          <h3><History />Предыдущее обращение</h3>
          {previous ? <Link className="client-previous" href={'/admin/support/' + previous.id}>
            <strong className="between">{topic(previous)} <ChevronRight size={16} /></strong>
            {previous.preview && <p>{previous.preview}</p>}
            <small>{day(previous.createdAt)} · {previous.status === 'closed' ? 'Закрыто' : 'Открыто'}</small>
          </Link> : <small>Это первое обращение</small>}
        </section>
        {data.teams && <section>
          <h3><UsersRound />{data.teams.some(t => t.subscriptions) ? 'Команды и подписки' : 'Команды'}</h3>
          {!data.teams.length && <small>Нет активных команд</small>}
          {data.teams.map(team => <div key={team.id} className="client-team">
            <Link className="between" href={'/admin/teams/' + team.id + from}><strong>{team.name}</strong><ChevronRight size={16} /></Link>
            {team.members ? <details open={team.count <= 4}>
              <summary>Состав · {team.count}</summary>
              {team.members.map(m => <div className="between" key={m.id}>
                <span>{m.name}</span>{m.owner && <small>Владелец</small>}
              </div>)}
            </details> : <small>Участников · {team.count}</small>}
            {team.subscriptions?.length === 0 && <small>Нет активных подписок</small>}
            {team.subscriptions?.map(s => <div className="client-sub" key={s.productId}>
              <ProductLogo id={s.productId} /><span>{s.productName}</span><small>до {day(s.expiresAt)}</small>
            </div>)}
          </div>)}
        </section>}
        {data.purchases && <section>
          <h3><ReceiptText />Последние покупки</h3>
          {!data.purchases.length && <small>Нет подтверждённых покупок</small>}
          {data.purchases.map(p => <div className="between" key={p.id}>
            <div>{p.productName}<small>{day(p.date)}{p.renewal && ' · Продление'}</small></div>
            <strong>{p.amount.toLocaleString('ru-RU')} {p.currency === 'rub' ? '₽' : '$'}</strong>
          </div>)}
        </section>}
      </>}
      <button className="client-jump" onClick={() => document.querySelector('.admin-chat')?.scrollIntoView()}>К переписке</button>
    </aside>
  )
}
