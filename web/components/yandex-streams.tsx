import { ArrowLeft, CalendarDays, ChevronRight, Inbox, Mail, Plus, Settings, UserPlus, UsersRound } from 'lucide-react'
import { useHub } from '@/lib/data'
import { EmptyState } from './ui'
import { ProductIcon } from './subscription-card'
import { Input } from './ui/input'
import type { Option } from './checkout'

type Stream = {
  name: string
  active: boolean
  members: number
  occupied: number
  capacity: number
  endsAt: string | null
}
export type YandexView =
  | { view: 'list'; streams: (Stream & { index: number })[]; pending: number }
  | { view: 'stream'; stream: Stream; chat: string }
  | { view: 'create' }
  | { view: 'queue' }

function Summary({ stream, linked = false }: { stream: Stream; linked?: boolean }) {
  return <>
    <span className="ys-name">
      <ProductIcon id="yandex_360" />
      <strong>{stream.name}</strong>
      {linked && <ChevronRight size={19} />}
    </span>
    <span className="ys-info">
      <span className="ys-status" data-active={stream.active}>{stream.active ? 'Активен' : 'Закрыт'}</span>
      <span><CalendarDays size={15} />{stream.endsAt ? 'До ' + stream.endsAt : 'Без даты окончания'}</span>
    </span>
    <span className="ys-stats">
      <span>Участники <b>{stream.members}</b></span>
      <span>Занято мест <b>{stream.occupied}{stream.capacity > 0 && ' из ' + stream.capacity}</b></span>
    </span>
    {stream.capacity > 0 && <span className="ys-track" aria-hidden>
      <span style={{ width: Math.min(100, 100 * stream.occupied / stream.capacity) + '%' }} />
    </span>}
  </>
}

export function YandexStreams({ data, buttons, busy, choose, create }: {
  data: YandexView
  buttons: Option[]
  busy: boolean
  choose: (button: Option) => void
  create: (text: string) => void
}) {
  const { me } = useHub()
  const edit = me.permissions.includes('yandex.manage')
  const action = (kind: string) => buttons.find(b => b.kind === kind)
  const back = buttons.find(b => b.text.startsWith('‹'))
  const queue = action('queue')
  const add = action('newstream')
  if (data.view === 'list') return <div className="ys">
    <div className="ys-toolbar">
      <h2>Потоки <small>{data.streams.length}</small></h2>
      <button className="accent-button" disabled={busy || !edit || !add} onClick={() => add && choose(add)}>
        <Plus size={18} />Новый поток
      </button>
    </div>
    {queue && <button className="ys-queue card" disabled={busy} onClick={() => choose(queue)}>
      <Inbox size={21} />Заявки на поток
      <span>{data.pending}</span><ChevronRight size={18} />
    </button>}
    <div className="ys-grid">
      {[...data.streams].sort((a, b) => Number(b.active) - Number(a.active)).map(stream => {
        const open = buttons.find(b => b.index === stream.index && b.kind === 's')
        return <button className="card ys-stream" key={stream.index} disabled={busy || !open}
          onClick={() => open && choose(open)}>
          <Summary stream={stream} linked />
        </button>
      })}
    </div>
    {!data.streams.length && <p className="card panel muted">Потоков пока нет.{edit && ' Создай первый поток, чтобы добавить участников.'}</p>}
  </div>

  const requests = buttons.filter(b => b.kind === 'request')
  return <div className="ys">
    {back && <button className="backlink" disabled={busy} onClick={() => choose(back)}>
      <ArrowLeft size={17} />К потокам
    </button>}
    {data.view === 'create' && <form className="card panel stack ys-create" onSubmit={event => {
      event.preventDefault()
      const name = String(new FormData(event.currentTarget).get('name') || '').trim()
      if (name) create(name)
    }}>
      <h2>Новый поток</h2>
      <label className="field">Название или номер потока
        <Input autoFocus required pattern=".*\S.*" name="name" placeholder="Например, Поток 12" />
      </label>
      <p className="muted">После создания сможешь указать количество мест и срок действия.</p>
      <button className="accent-button" disabled={busy}>Создать поток</button>
    </form>}
    {data.view === 'queue' && <section className="card panel stack">
      <h2>Заявки на поток</h2>
      {!requests.length && <EmptyState inline art="review" title="Нет заявок на проверку"/>}
      {requests.map(b => <button key={b.index} className="ys-row" disabled={busy} onClick={() => choose(b)}>
        <Mail size={18} />{b.text}<ChevronRight size={17} />
      </button>)}
    </section>}
    {data.view === 'stream' && <section className="card ys-stream">
      <Summary stream={data.stream} />
      {data.chat && <span className="muted">Чат · {data.chat}</span>}
      <div>
        {([['members', 'Участники потока', UsersRound], ['newmember', 'Добавить участника', UserPlus],
          ['settings', 'Настройки потока', Settings]] as const).map(([kind, label, Icon]) => {
          const option = action(kind)
          if (!option && kind !== 'newmember') return null
          return <button className="ys-row" key={kind} disabled={busy || !option || (kind === 'newmember' && !edit)} onClick={() => option && choose(option)}>
            <Icon size={18} />{label}<ChevronRight size={17} />
          </button>
        })}
      </div>
      <small className="muted">Чтобы назначить подписку, добавь участника с его Telegram ID.</small>
    </section>}
  </div>
}
