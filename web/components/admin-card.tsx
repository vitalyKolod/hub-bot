'use client'
import { Fragment, useState, type ReactNode } from 'react'
import { CalendarDays, FileText, KeyRound, Mail, MessageCircle, Tag, Wallet, AtSign, ArrowLeft, BadgeCheck, Check, Church, Crown, ExternalLink, MapPin, Monitor, Pencil, Plus, Trash2, UserMinus, UserPlus, Users, X } from 'lucide-react'
import type { Option } from './checkout'
import { UserAvatar } from './user-avatar'
import { ProductIcon } from './subscription-card'
import { useHub, teamInitials } from '@/lib/data'

type Person = { id: number; name: string; username?: string }
export type AdminCard =
  | { kind: 'user'; person: Person; city?: string; church?: string; registered: boolean
      teams: { name: string; owner: boolean }[] }
  | { kind: 'team'; name: string; owner: Person; members: Person[]; devices: string[]
      products: { id: string; name: string; status: string; days?: number; expiry?: string
        flow?: number; login?: string; password?: string; chat?: boolean }[] }

function Editable({ label, value, save, busy, secret, draftValue }: {
  secret?: boolean; draftValue?: string
  label: string; value?: string; save?: (value: string) => void; busy: boolean
}) {
  const [editing, set] = useState(false)
  const title = label === 'ФИО' || label === 'Email' || label === 'Telegram ID' ? label :
    label === 'Цена, ₽' ? 'цену' : label === 'Действует до' ? 'дату окончания' : label.toLowerCase()
  const initial = secret || value === '—' ? '' : draftValue ?? value ?? ''
  const [draft, change] = useState(initial)
  const multiline = label === 'Описание' || label === 'Примечание'
  const Control = multiline ? 'textarea' : 'input'
  if (editing && save) return (
    <form className="card-edit" onSubmit={(e) => {
      e.preventDefault()
      if (draft.trim() && !busy) save(draft.trim())
    }} onKeyDown={(e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); set(false) }
    }}>
      <Control autoFocus type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'}
        aria-label={label} value={draft} maxLength={multiline ? 4000 : 150} required disabled={busy}
        onChange={e => change(e.target.value)} />
      <button className="card-tool save" title="Сохранить" disabled={!draft.trim() || busy}><Check /></button>
      <button type="button" className="card-tool" title="Отменить" disabled={busy} onClick={() => set(false)}><X /></button>
    </form>
  )
  return <div className="card-edit">
    <span>{secret && value && value !== '—' ? <details><summary>Показать пароль</summary>{value}</details> : value || 'Не указано'}</span>
    {save && <button className="card-tool" title={'Изменить ' + title} disabled={busy}
      onClick={() => { change(initial); set(true) }}><Pencil /></button>}
  </div>
}

function PersonLine({ person, crown }: { person: Person; crown?: boolean }) {
  return <div className="card-person">
    <UserAvatar id={person.id} name={person.name} />
    <div><strong>{person.name} {crown && <Crown size={14} />}</strong>
      <small>{person.username && '@' + person.username + ' · '}ID {person.id}</small>
    </div>
  </div>
}

export function RecordCard({ card, buttons, run, busy, copy }: {
  card: AdminCard; buttons: Option[]; run: (button: Option, value?: string) => void
  busy: boolean; copy?: ReactNode
}) {
  const { me } = useHub()
  const [expanded, toggle] = useState(false)
  const user = card.kind === 'user'
  const edit = me.permissions.includes(user ? 'users.edit' : 'teams.edit')
  const person = user ? card.person : card.owner
  const get = (kind: string) => buttons.find(b => b.kind === kind)
  const field = (kind: string, label: string, value?: string) => {
    const button = get('edit:' + kind)
    return <Editable label={label} value={value} busy={busy}
      save={edit && button ? next => run(button, next) : undefined} />
  }
  function tool(kind: string, label: string, Icon = Pencil, allowed = edit) {
    const button = get(kind)
    return allowed && button && <button className={'card-tool tool-' + kind} disabled={busy}
      title={label} aria-label={label} onClick={() => run(button)}><Icon /></button>
  }
  function command(kind: string, label: string, icon: ReactNode) {
    const button = get(kind)
    return button && <button className="card-command" disabled={busy} onClick={() => run(button)}>{icon}{label}</button>
  }
  const link = buttons.find(b => b.url)?.url
  const telegram = link && <a className="card-link" href={link} target="_blank" rel="noreferrer">
    {person.username ? '@' + person.username : 'Открыть профиль'} <ExternalLink size={14} />
  </a>
  const group = user ? 'Команды' : 'Состав'
  const teams = buttons.filter(b => b.kind === 'team')
  const back = get('back')
  return <section className="record-card" aria-busy={busy}>
    <div className="record-heading">
      {user ? <UserAvatar id={person.id} name={person.name} /> :
        <span className="avatar team-initials">{teamInitials(card.name)}</span>}
      {user ? field('fio', 'ФИО', person.name) : field('name', 'название команды', card.name)}
      <div className="record-tools">{copy}{user ? tool('del', 'Удалить пользователя', Trash2) :
        tool('delete', 'Удалить команду', Trash2)}</div>
    </div>
    {user ? <>
      <dl className="record-fields">
        <dt><AtSign /> Telegram</dt><dd>{telegram || '—'}</dd>
        <dt><MapPin /> Город</dt><dd>{field('city', 'город', card.city)}</dd>
        <dt><Church /> Церковь</dt><dd>{field('church', 'церковь', card.church)}</dd>
        <dt><BadgeCheck /> Регистрация</dt><dd>{card.registered ? 'Завершена' : 'Не завершена'}</dd>
        {get('yandex') && <><dt><ProductIcon id="yandex_360" /> Яндекс 360</dt>
          <dd>{command('yandex', 'Добавить', <Plus />)}</dd></>}
      </dl>
    </> : <>
      <div className="record-section"><Crown /> Владелец {tool('owner', 'Передать владение')}</div>
      <div className="record-row"><PersonLine person={person} />{telegram}</div>
      <div className="record-section">Подписки</div>
      {card.products.map(p => <div key={p.id} className="record-row">
        <ProductIcon id={p.id} />
        <div className="grow">
          <strong>{p.name}</strong>
          {p.expiry && <small>{p.days} дн. · до {p.expiry}</small>}
          {p.flow && <small>Поток №{p.flow}</small>}
          {p.login && <small>Логин · {p.login}</small>}
          {p.password && <details><summary>Показать пароль</summary>{p.password}</details>}
          {p.chat && <small>Чат подключён</small>}
        </div>
        <span className="record-status" data-active={p.status === 'Активна'}>{p.status}</span>
        {tool(p.id, 'Изменить подписку ' + p.name)}
      </div>)}
      <div className="record-section"><Monitor /> Устройства · {card.devices.length}
        {tool('devices', 'Управлять устройствами', Pencil, me.permissions.includes('streams.view') || edit)}</div>
      {card.devices.map((d,i) => <div key={i} className="record-row">{d}</div>)}
    </>}
    <div className="record-section"><Users /> {group} · {user ? card.teams.length : card.members.length}
      {edit && <button className="card-tool" title={'Изменить · ' + group} aria-expanded={expanded}
        disabled={busy} onClick={() => toggle(!expanded)}>{expanded ? <X /> : <Pencil />}</button>}
    </div>
    {expanded && <div className="record-menu">
      {user ? <>
        {command('ct', 'Создать команду', <Plus />)}
        {command('addteam', 'Добавить в команду', <UserPlus />)}
        {command('rmteam_menu', 'Убрать из команды', <UserMinus />)}
      </> : <>
        {command('mem:add', 'Добавить участника', <UserPlus />)}
        {command('mem:rmmenu', 'Удалить участника', <UserMinus />)}
      </>}
    </div>}
    {user ? card.teams.length ? card.teams.map((team,i) =>
      <div className="record-row" key={i}>
        <span className="avatar team-initials">{teamInitials(team.name)}</span>
        <strong className="grow">{team.name}</strong>
        {team.owner && <Crown size={16} aria-label="Владелец" />}
        {teams[i] && me.permissions.includes('teams.view') &&
          <button title={'Управлять · ' + team.name} className="card-tool" disabled={busy} onClick={() => run(teams[i])}><Pencil /></button>}
      </div>) : <small>Нет команд</small> :
      card.members.map(m => <PersonLine key={m.id} person={m} crown={m.id === person.id} />)}
    {back && command('back', back.text.replace(/^[‹←]\s*/, ''), <ArrowLeft />)}
  </section>
}

export type DetailFields = {
  title: string
  product?: string
  personId?: number
  permission: string
  rows: { label: string; value: string; menu?: boolean; secret?: boolean; draft?: string; index: number }[]
}

const marks: Record<string, typeof Tag> = {
  'Цена, ₽': Wallet, Сумма: Wallet, Статус: BadgeCheck, 'Действует до': CalendarDays,
  'Ссылка на чат': MessageCircle, Чат: MessageCircle, 'ID чата для опроса': MessageCircle,
  Логин: AtSign, Email: Mail, Username: AtSign, Пароль: KeyRound, 'Почта администратора': Mail,
  Места: Users, Вместимость: Users, 'Количество мест': Users, 'Заполнено мест': Users,
  Устройства: Monitor, Команды: Users, Пользователи: Users, Описание: FileText, Примечание: FileText,
}
export function FieldList({ data, busy, save }: {
  data: DetailFields; busy: boolean; save: (index: number, value?: string) => void
}) {
  const { me } = useHub()
  return <section className="record-card">
    <div className="record-heading">
      {data.personId ? <UserAvatar id={data.personId} name={data.product ? data.rows[0]?.value : data.title} /> :
        data.product && <ProductIcon id={data.product} />}
      <strong>{data.title}</strong>
    </div>
    <dl className="record-fields">
      {data.rows.map((row, i) => {
        const Icon = marks[row.label] || Tag
        return <Fragment key={i}>
          <dt><Icon />{row.label}</dt>
          <dd>{row.menu ? <div className="card-edit"><span>{row.value}</span>
            {row.index >= 0 && me.permissions.includes(data.permission) &&
              <button className="card-tool" title={'Изменить ' + row.label.toLowerCase()} disabled={busy}
                onClick={() => save(row.index)}><Pencil /></button>}
          </div> : <Editable label={row.label} value={row.value} secret={row.secret} draftValue={row.draft}
            busy={busy} save={row.index >= 0 && me.permissions.includes(data.permission)
              ? value => save(row.index, value) : undefined} />}</dd>
        </Fragment>
      })}
    </dl>
  </section>
}
