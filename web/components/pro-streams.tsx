import { CalendarDays, ChartNoAxesCombined, ChevronRight, MonitorPlay, Plus } from 'lucide-react'
import { useHub } from '@/lib/data'
import { ProductIcon } from './subscription-card'
import type { Option } from './checkout'

export type ProStreamList = {
  prices: number
  create: number
  collections: number
  rows: {
    index: number
    number: number
    collecting: boolean
    active: boolean
    expires: string | null
    teams: number
    users: number
    capacity: number
  }[]
}

export function ProStreams({ data, buttons, choose, busy, error }: {
  data: ProStreamList
  buttons: Option[]
  choose: (button: Option) => void
  busy: boolean
  error?: string
}) {
  const { me } = useHub()
  const create = buttons[data.create]
  const collections = buttons[data.collections]
  const canCreate = me.permissions.includes('streams.edit') && create
  const rows = data.rows
  return <section className="ys pro-streams" aria-busy={busy}>
    <div className="ys-toolbar flex-wrap">
      <span className="flex items-center gap-2 text-sm text-neutral-300">
        <MonitorPlay size={18}/> Активные потоки
        <b className="text-white">{rows.filter(row => row.active).length} из {rows.length}</b>
      </span>
      <div className="flex flex-wrap gap-2">
        {canCreate && buttons[data.prices] && <button className="secondary-button" disabled={busy}
          onClick={() => choose(buttons[data.prices])}>Цены</button>}
        {collections && <button className="secondary-button" disabled={busy} onClick={() => choose(collections)}>
          <ChartNoAxesCombined size={17}/> Сборы
        </button>}
        {canCreate && <button className="accent-button" disabled={busy} onClick={() => choose(create)}>
          <Plus size={17}/> Новый поток
        </button>}
      </div>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="ys-grid">
      {rows.map(row => {
        const open = buttons[row.index]
        return <button key={row.number} className="card ys-stream" data-active={row.active} disabled={busy || !open} onClick={() => choose(open)}>
          <span className="ys-name"><ProductIcon id="propresenter" />
            <strong>Поток №{row.number}</strong><ChevronRight size={18}/>
          </span>
          <span className="ys-info">
            <span className="ys-status" data-active={row.active}>{row.active ? 'Активен' : 'Неактивен'}</span>
            <span><CalendarDays size={15}/>{row.expires ? 'До ' + row.expires : 'Без даты окончания'}</span>
          </span>
          {row.collecting && <span className="ys-status" data-active="true">Сбор идёт</span>}
          <span className="ys-stats">
            <span>Команды <b>{row.teams}</b></span>
            <span>Пользователи <b>{row.users}</b></span>
            <span>Места <b>{row.capacity}</b></span>
          </span>
        </button>
      })}
    </div>
    {!rows.length && <div className="card panel grid justify-items-center gap-3 py-10 text-center">
      <ProductIcon id="propresenter" />
      <h2>Потоков пока нет</h2>
      {canCreate && <p className="muted text-sm">Создай первый поток, чтобы подключить команды.</p>}
    </div>}
  </section>
}
