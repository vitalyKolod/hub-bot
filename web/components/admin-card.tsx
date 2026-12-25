'use client'
import { Confirm } from './controls'
import { TelegramContact } from '@/components/telegram-contact'
import { DeleteTeam } from './team-settings'
import { Fragment, useState, type ReactNode } from 'react'
import { CalendarDays, FileText, KeyRound, Mail, MessageCircle, Tag, Wallet, AtSign, Settings, ChevronRight, BadgeCheck, Check, Church, Crown, MapPin, Monitor, SquarePen, Plus, Trash2, UserMinus, UserPlus, Users, X } from 'lucide-react'
import type { Option } from './checkout'
import { WebVisitIcon } from './web-visit-icon'
import { UserAvatar } from './user-avatar'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogTitle, AlertDialogTrigger,
} from './ui/alert-dialog'
import { ProductIcon } from './subscription-card'
import { Secret, Login } from './secret'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { OwnerMark, TeamMark } from './team-mark'
import { useHub } from '@/lib/data'

type Person = { id: number; name: string; username?: string }
export type AdminCard =
  | { kind: 'user'; person: Person; hasWebVisit?: boolean; city?: string; church?: string; registered: boolean; missing?: string[]
      teams: { id: string; name: string; owner: boolean }[] }
  | { kind: 'team'; id: string; name: string; owner: Person; members: (Person & { canOwn: boolean })[]; devices: string[]
      products: { id: string; name: string; status: string; days?: number; expiry?: string
        flow?: number; login?: string; password?: string; chat?: boolean }[] }

export function Editable({ label, value, save, busy, secret, draftValue, suffix, maxLength }: {
  maxLength?: number
  suffix?: ReactNode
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
      <Control autoFocus inputMode={label.endsWith(', $') ? 'decimal' : label === 'Цена, ₽' ? 'numeric' : undefined} type={secret ? 'password' : 'text'} autoComplete={secret ? 'new-password' : 'off'}
        aria-label={label} value={draft} maxLength={maxLength ?? (multiline ? 4000 : 150)} required disabled={busy}
        onChange={e => change(e.target.value)} />
      <button className="card-tool save" title="Сохранить" disabled={!draft.trim() || busy}><Check /></button>
      <button type="button" className="card-tool" title="Отменить" disabled={busy} onClick={() => set(false)}><X /></button>
    </form>
  )
  return <div className="card-edit">
    <span>{secret && value && value !== '—' ? <Secret value={value} /> : value || 'Не указано'}{suffix}</span>
    {save && <button className="card-tool" title={'Изменить ' + title} disabled={busy}
      onClick={() => { change(initial); set(true) }}><SquarePen /></button>}
  </div>
}

function PersonLine({ person, crown, profile }: { person: Person; crown?: boolean; profile?: string }) {
  return <div className="card-person">
    <span className="person-mark"><UserAvatar id={person.id} name={person.name} />{crown && <OwnerMark />}</span>
    <div>
      {profile ? <Link className="record-name person-profile" href={profile}>
        <strong>{person.name}</strong><ChevronRight size={16} />
      </Link> : <strong>{person.name}</strong>}
      <small><TelegramContact id={person.id} username={person.username} className="card-link" /> · ID {person.id}</small>
    </div>
  </div>
}

function OwnerPicker({ team, busy, transfer }: {
  team: Extract<AdminCard, { kind: 'team' }>; busy: boolean; transfer: (id: string) => void
}) {
  const [selected, select] = useState<number>()
  const candidates = team.members.filter(m => m.canOwn)
  return <AlertDialog onOpenChange={open => { if (open) select(undefined) }}>
    <AlertDialogTrigger asChild>
      <button className="card-command" disabled={busy}><Crown />Передать права администратора</button>
    </AlertDialogTrigger>
    <AlertDialogContent className="hub-confirm owner-picker">
      <AlertDialogTitle>Передать права администратора</AlertDialogTitle>
      <AlertDialogDescription>
        {candidates.length
          ? 'Выбери нового администратора команды «' + team.name + '». ' + team.owner.name + ' останется участником.'
          : 'В команде нет других активных участников.'}
      </AlertDialogDescription>
      {candidates.length > 0 &&
        <div className="owner-options" role="radiogroup" aria-label="Новый администратор команды">
          {candidates.map(m => <label key={m.id}>
            <input type="radio" name="owner" checked={selected === m.id} onChange={() => select(m.id)} />
            <UserAvatar id={m.id} name={m.name} />
            <span><strong>{m.name}</strong><small>{m.username && '@' + m.username + ' · '}ID&nbsp;{m.id}</small></span>
          </label>)}
        </div>
      }
      <AlertDialogFooter>
        <AlertDialogCancel>{candidates.length ? 'Отмена' : 'Закрыть'}</AlertDialogCancel>
        {candidates.length > 0 &&
          <AlertDialogAction className="accent-button" disabled={!selected || busy}
            onClick={() => selected && transfer(String(selected))}>Подтвердить передачу</AlertDialogAction>}
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>
}

export function RecordCard({ card, buttons, run, busy, copy, context = '' }: {
  card: AdminCard; buttons: Option[]; run: (button: Option, value?: string) => void
  busy: boolean; copy?: ReactNode; context?: string
}) {
  const { me } = useHub()
  const [expanded, toggle] = useState(false)
  const inSupport = usePathname().startsWith('/admin/support/')
  const user = card.kind === 'user'
  const edit = me.permissions.includes(user ? 'users.edit' : 'teams.edit')
  const person = user ? card.person : card.owner
  const memberParams = new URLSearchParams(context)
  if (!user) memberParams.set('team', card.id)
  const profile = (id: number) => me.permissions.includes('users.view')
    ? '/admin/users/' + id + '?' + memberParams : undefined
  const get = (kind: string) => buttons.find(b => b.kind === kind)
  const owner = get('owner')
  const field = (kind: string, label: string, value?: string) => {
    const button = get('edit:' + kind)
    return <Editable label={label} value={value} busy={busy || !edit}
      suffix={user && kind === 'fio' && card.hasWebVisit !== undefined && <> <WebVisitIcon visited={card.hasWebVisit} /></>}
      save={button && edit ? next => run(button, next) : undefined} />
  }
  function tool(kind: string, label: string, Icon = Settings, allowed = edit) {
    const button = get(kind)
    return button && <button className={'card-tool tool-' + kind} disabled={busy || !allowed}
      title={label} aria-label={label} onClick={() => run(button)}><Icon /></button>
  }
  function command(kind: string, label: string, icon: ReactNode) {
    const button = get(kind)
    return button && <button className="card-command" disabled={busy || (!!button.permission && !me.permissions.includes(button.permission))} onClick={() => run(button)}>{icon}{label}</button>
  }
  const telegram = <TelegramContact id={person.id} username={person.username} className="card-link" refresh />
  const group = user ? 'Команды' : 'Состав'
  return <section className="record-card" aria-busy={busy}>
    <div className={user ? 'record-heading profile-heading' : 'record-heading'}>
      {user ? <UserAvatar id={person.id} name={person.name} /> :
        <TeamMark name={card.name} />}
      {user ? field('fio', 'ФИО', person.name) : field('name', 'название команды', card.name)}
      {user && edit && tool('del', 'Удалить пользователя', Trash2)}
      <div className="record-tools">{user ? copy : <DeleteTeam id={card.id} name={card.name} admin disabled={busy || !edit} />}</div>
    </div>
    {user ? <>
      <dl className="record-fields">
        <dt><AtSign /> Telegram</dt><dd>{telegram}</dd>
        <dt><MapPin /> Город</dt><dd>{field('city', 'город', card.city)}</dd>
        <dt><Church /> Церковь</dt><dd>{field('church', 'церковь', card.church)}</dd>
        <dt><BadgeCheck /> Регистрация</dt><dd>{card.registered ? 'Завершена' : <div className="stack">
          <span>{card.missing?.length ? 'Заполни корректно — ' + card.missing.join(', ') : 'Нет подтверждения'}</span>
          {edit && get('register') && <Confirm
            title={card.teams.some(t => t.owner) ? 'Завершить регистрацию?' : 'Завершить регистрацию и создать команду по городу и церкви?'}
            run={() => run(get('register')!)}>
            <button className="card-command" disabled={busy}><BadgeCheck />Завершить регистрацию</button>
          </Confirm>}
        </div>}</dd>
        {get('yandex') && <><dt><ProductIcon id="yandex_360" /> Яндекс 360</dt>
          <dd>{command('yandex', 'Добавить', <Plus />)}</dd></>}
      </dl>
    </> : <>
      <PersonLine person={person} crown profile={profile(person.id)} />
      <div className="record-section">Подписки</div>
      {card.products.map(p => <div key={p.id} className="record-row">
        <ProductIcon id={p.id} />
        <div className="grow">
          {edit && get(p.id) ? <Link className="record-name product-settings"
            href={'/admin/teams/' + card.id + '/' + p.id + context} aria-label={'Настроить подписку ' + p.name}>
            <strong>{p.name}</strong><Settings size={16} />
          </Link> : <strong>{p.name}</strong>}
          {p.expiry && <small>{p.days} дн. · до {p.expiry}</small>}
          {p.flow && <small>Поток №{p.flow}</small>}
          {p.login && <small><Login value={p.login} /></small>}
          {p.password && <Secret value={p.password} />}
          {p.chat && <small>Чат подключён</small>}
        </div>
        <span className="record-status" data-active={p.status === 'Активна'}>{p.status}</span>
      </div>)}
      <div className="record-section"><Monitor /> Устройства · {card.devices.length}
        {tool('devices', 'Управлять устройствами', Settings, me.permissions.includes('streams.view') || edit)}</div>
      {card.devices.map((d,i) => <div key={i} className="record-row">{d}</div>)}
    </>}
    <div className="record-section"><Users /> {group} · {user ? card.teams.length : card.members.length}
      {edit && <button className="card-tool" title={'Изменить · ' + group} aria-expanded={expanded}
        disabled={busy} onClick={() => toggle(!expanded)}>{expanded ? <X /> : <Settings />}</button>}
    </div>
    {edit && expanded && <div className="record-menu">
      {user ? <>
        {command('ct', 'Создать команду', <Plus />)}
        {command('addteam', 'Добавить в команду', <UserPlus />)}
        {command('rmteam_menu', 'Убрать из команды', <UserMinus />)}
      </> : <>
        {command('mem:add', 'Добавить участника', <UserPlus />)}
        {command('mem:rmmenu', 'Удалить участника', <UserMinus />)}
        {owner && <OwnerPicker team={card} busy={busy} transfer={id => run(owner, id)} />}
      </>}
    </div>}
    {user ? card.teams.length ? card.teams.map(team => {
      const row = <><TeamMark name={team.name} owner={team.owner} /><strong>{team.name}</strong></>
      const params = new URLSearchParams(context)
      if (!inSupport) params.set('profile', String(person.id))
      return me.permissions.includes('teams.view')
        ? <Link className="record-row team-target" key={team.id} href={'/admin/teams/' + team.id + '?' + params}>
            {row}<ChevronRight size={16} />
          </Link>
        : <div className="record-row" key={team.id}>{row}</div>
    }) : <small>Нет команд</small> :
      card.members.map(m => <PersonLine key={m.id} person={m} crown={m.id === person.id} profile={profile(m.id)} />)}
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
export function FieldList({ data, busy, save, header, status }: {
  status?: ReactNode
  header?: ReactNode
  data: DetailFields; busy: boolean; save: (index: number, value?: string) => void
}) {
  const { me } = useHub()
  return <section className="record-card">
    <div className="record-heading">
      {data.personId ? <UserAvatar id={data.personId} name={data.product ? data.rows[0]?.value : data.title} /> :
        data.product && <ProductIcon id={data.product} />}
      <strong>{data.title}</strong>
      {status}
    </div>
    {header}
    <dl className="record-fields">
      {data.rows.map((row, i) => {
        const Icon = marks[row.label] || Tag
        return <Fragment key={i}>
          <dt><Icon />{row.label}</dt>
          <dd>{row.menu ? <div className="card-edit"><span>{row.value}</span>
            <button className="card-tool" title={'Изменить ' + row.label.toLowerCase()}
              disabled={busy || row.index < 0 || !me.permissions.includes(data.permission)}
              onClick={() => save(row.index)}><Settings /></button>
          </div> : <Editable label={row.label} value={row.value} secret={row.secret} draftValue={row.draft}
            busy={busy || !me.permissions.includes(data.permission)} save={me.permissions.includes(data.permission) && row.index >= 0
              ? value => save(row.index, value) : undefined} />}</dd>
        </Fragment>
      })}
    </dl>
  </section>
}
