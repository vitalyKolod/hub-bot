import { ChevronRight, ExternalLink, LockKeyhole, Mail, MessageCircle, MinusCircle, Monitor, Plus, RefreshCw, Users } from 'lucide-react'
import type { Option } from './checkout'
import { Login, Secret } from './secret'
import { useHub, date } from '@/lib/data'
import { SubscriptionTerm } from './subscription-term'
import { ProductIcon } from './subscription-card'
import { StatusBadge } from './status-badge'

type Device = { name: string; notice?: string; replace?: number; release?: number }
type Flow = { number: number; total: number; devices: Device[]; add?: number; reduce?: number }
export type DeviceView =
  | { view: 'devices'; team: string; flows: Flow[]; extra?: number; requests: string[] }
  | { view: 'stream'; number: number; capacity: number; rows: { name: string; own: boolean }[] }
  | { view: 'activation'; team: string; used: number; total: number
      access: { number?: number; email?: string; password?: string; expires?: string }[] }

export function DevicePanel({ panel, options, busy, choose }: {
  panel: DeviceView; options: Option[]; busy: boolean; choose: (button: Option) => void
}) {
  const { team } = useHub()
  const sub = team?.subscriptions.find(s => s.productId === 'propresenter')
  const run = (index: number) => ({ disabled: busy, onClick: () => choose(options[index]) })

  if (panel.view === 'stream') return <div className="device-panel">
    <strong>Активные устройства · {panel.rows.length}{panel.capacity > 0 && ' из ' + panel.capacity}</strong>
    <ul className="stream-devices" tabIndex={0} aria-label="Устройства потока">
      {panel.rows.map(({ name, own }, index) => <li key={index} data-own={own}>
        <Monitor size={20} /><span>{name}{own && <small>Ваше устройство</small>}</span>
      </li>)}
    </ul>
  </div>

  if (panel.view === 'devices') return <div className="device-panel">
    {panel.flows.map(flow => <section key={flow.number}>
      <div className="between">
        <div>ProPresenter · Поток №{flow.number}<small>Команда · <b>{panel.team}</b></small></div>
        <span className="seat-count" aria-label={`Активировано ${flow.devices.length} из ${flow.total}`}>
          {flow.devices.length}/{flow.total}
        </span>
      </div>
      {flow.devices.map((d, i) => <div key={i} className="device-slot">
        <strong>{d.name}{d.notice && <small>{d.notice}</small>}</strong>
        {d.replace !== undefined && <button className="secondary-button" {...run(d.replace)}
          title="Заменить устройство" aria-label={'Заменить ' + d.name}><RefreshCw color="#ffca39" size={20} /></button>}
        {d.release !== undefined && <button className="secondary-button" {...run(d.release)}
          title="Отказаться от устройства" aria-label={'Отказаться от ' + d.name}><MinusCircle color="#ff555c" size={20} /></button>}
      </div>)}
      {Array.from({ length: flow.total - flow.devices.length }, (_, i) => flow.add === undefined
        ? <small key={i}>Свободное место</small>
        : <button key={i} className="secondary-button device-add" {...run(flow.add)}>
          <Plus color="#56df73" size={23} />Добавить устройство
        </button>)}
      {flow.reduce !== undefined && <button className="device-link" {...run(flow.reduce)}>Уменьшить число мест</button>}
    </section>)}
    {!panel.flows.length && <span>Устройства команды «{panel.team}»</span>}
    {panel.requests.map((request, i) => <small key={i}>{request} · добавление на проверке</small>)}
    {panel.extra !== undefined && <button className="device-link" {...run(panel.extra)}>{options[panel.extra].text}</button>}
  </div>

  return <div className="device-panel">
    <div className="activation-team"><Users size={20} /><strong><small>Команда</small>{panel.team}</strong></div>
    <section className="activation-term">
      <div className="between">
        <strong><ProductIcon id="propresenter" />ProPresenter</strong>
        {sub && <StatusBadge subscription={sub} />}
      </div>
      {sub?.renewalPending && <small>Продление на проверке</small>}
      {sub && <SubscriptionTerm subscription={sub} />}
    </section>
    {panel.access.map((a, i) => <section key={i}>
      <small>{[(a.email || a.password) && 'Данные для активации', a.number && 'Поток №' + a.number].filter(Boolean).join(' · ')}</small>
      {panel.access.length > 1 && a.expires && <small>До {date(a.expires)}</small>}
      {a.email && <div className="activation-field"><Mail size={17} /><Login value={a.email} /></div>}
      {a.password && <div className="activation-field"><LockKeyhole size={17} />Пароль <Secret value={a.password} /></div>}
    </section>)}
    <section>
      {options.map(b => {
        const manage = b.text === 'УСТРОЙСТВА'
        if (b.url) return <a className="device-link" key={b.index} href={b.url} target="_blank" rel="noreferrer">
          <MessageCircle size={17} />{b.text}<ExternalLink size={14} />
        </a>
        return <button className="secondary-button device-action" key={b.index} disabled={busy} onClick={() => choose(b)}>
          <Monitor size={19} /><span>{manage ? 'Управление моими устройствами' : b.text}
            {manage && panel.total > 0 && <small>Активировано {panel.used} из {panel.total}</small>}
          </span><ChevronRight size={16} />
        </button>
      })}
    </section>
  </div>
}
