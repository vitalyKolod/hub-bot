import { Activity, CircleAlert, X } from 'lucide-react'
import { Period } from './crm-report'
import './audit-charts.css'

const actors = [
  { id: 'user', name: 'Пользователи', color: '#ff893c' },
  { id: 'admin', name: 'Администраторы', color: '#a597ff' },
  { id: 'system', name: 'Система', color: '#65d6b0' },
] as const

type Counts = Record<typeof actors[number]['id'] | 'total', number>
type Point = Counts & { start: number; end: number }
export type AuditActivity = {
  from: string; to: string; today: string
  counts: Counts & { failed: number }
  trend: Point[]
}
const day = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit' })
const hour = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', hour: '2-digit', minute: '2-digit' })
const number = new Intl.NumberFormat('ru-RU')

function interval(point: Point) {
  const ms = point.end - point.start
  if (ms === 3600000) return hour.format(point.start) + ' – ' + hour.format(point.end)
  return day.format(point.start) + (ms > 86400000 ? ' – ' + day.format(point.end - 1) : '')
}

export function AuditCharts({ data, change, period, actor, slot, group, busy }: {
  data: AuditActivity; period: string; actor: string; slot: string; group: string; busy: boolean
  change: (filter: Partial<Record<'period' | 'actor' | 'slot' | 'group', string>>) => void
}) {
  const { counts, trend } = data
  const peak = Math.max(...trend.map(point => point.total), 1)
  const selected = trend.find(point => String(point.start) === slot)
  const source = actors.find(item => item.id === actor)
  const hourly = data.from === data.to
  const tick = Math.ceil(trend.length / 5)
  const user = counts.user / (counts.total || 1) * 100
  const admin = user + counts.admin / (counts.total || 1) * 100
  const ring = counts.total ? `conic-gradient(${actors[0].color} ${user}%, ${actors[1].color} ${user}% ${admin}%, ${actors[2].color} ${admin}%)` : 'var(--line)'
  return <section className="card audit-summary" aria-label="Статистика событий" aria-busy={busy}>
    <header>
      <h2><Activity size={19}/>Активность</h2>
      <Period title="Период журнала" report={data} params={period} change={period => change({ period })}/>
    </header>
    <div className="audit-graphs">
      <div className="audit-history">
        <div className="between">
          <span>{hourly ? day.format(trend[0].start) + ' · по часам' : 'События за период'} · МСК</span>
          <button type="button" className="audit-failed" aria-pressed={group === 'errors'}
            disabled={!counts.failed && group !== 'errors'} onClick={() => change({ group: group === 'errors' ? 'all' : 'errors', actor: '' })}>
            <CircleAlert size={14}/> Ошибки <b>{number.format(counts.failed)}</b>
          </button>
        </div>
        <div className="audit-plot">
          <div className="audit-scale" aria-hidden><span>{number.format(peak)}</span><span>{peak > 1 && peak % 2 === 0 ? number.format(peak / 2) : ''}</span><span>0</span></div>
          <div className="audit-bars">
            {trend.map((point, i) => {
              const label = interval(point)
              const active = selected === point
              return <button key={point.start} type="button" aria-label={label + ', событий ' + point.total}
                aria-pressed={active} disabled={!point.total && !active}
                onClick={() => change({ slot: active ? '' : String(point.start) })}>
                <span className="audit-stack" style={{ height: point.total / peak * 100 + '%' }}>
                  {actors.map(({ id, color }) => point[id] > 0 && <span key={id}
                    style={{ flex: point[id], background: color, opacity: actor && id !== actor ? .25 : 1 }}/>)}
                </span>
                {i % tick === 0 && i < trend.length - 1 && <time>{hourly ? hour.format(point.start) : day.format(point.start)}</time>}
                {!!point.total && <span className="audit-tip" data-edge={i < trend.length / 3 ? 'left' : i >= trend.length * 2 / 3 ? 'right' : undefined}>
                  {label} · {number.format(point.total)}
                </span>}
              </button>
            })}
          </div>
        </div>
      </div>
      <div className="audit-sources">
        <div className="audit-ring" style={{ background: ring }}>
          <div><strong>{number.format(counts.total)}</strong>Всего</div>
        </div>
        <div className="audit-legend">
          {actors.map(({ id, color, name }) => <button key={id} type="button" aria-pressed={actor === id}
            disabled={!counts[id] && actor !== id} onClick={() => change({ actor: actor === id ? '' : id })}>
            <i style={{ background: color }}/>{name}<b>{number.format(counts[id])}</b>
          </button>)}
        </div>
      </div>
    </div>
    {(selected || source) && <div className="audit-selection">
      {selected && <button onClick={() => change({ slot: '' })}>{interval(selected)} <X size={14}/></button>}
      {source && <button onClick={() => change({ actor: '' })}>{source.name} <X size={14}/></button>}
    </div>}
  </section>
}
