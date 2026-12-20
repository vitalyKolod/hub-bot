import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  ChartNoAxesCombined, Check, ChevronRight, LockKeyhole, LockKeyholeOpen, Monitor,
  Plus, RefreshCw, Search, Trash2, Users, X,
} from 'lucide-react'
import { api } from '@/lib/api'
import { useHub } from '@/lib/data'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Input } from './ui/input'
import { Confirm } from './controls'
import { FieldList, type DetailFields } from './admin-card'
import { TeamMark } from './team-mark'
import type { Option } from './checkout'

export type ProStream = { number: number; active: boolean } & (
  | { view: 'card'; teams: number; users: number; devices: number }
  | { view: 'teams'; teams: number; users: number; capacity: number }
  | { view: 'devices'; devices: number }
)
type Candidate = { id: string; name: string; owner?: string; flow?: number }
type Results = { items: Candidate[]; more?: boolean; total?: number; size?: number }
type PickerProps = { number?: number; busy: boolean; error?: string; add: (team: Candidate) => void }

export function TeamSearch({ number, busy, error, add }: PickerProps) {
  const { me } = useHub()
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(0)
  const [chosen, select] = useState<Candidate>()
  const value = query.trim()
  useEffect(() => {
    const timer = setTimeout(() => setTerm(value), 200)
    return () => clearTimeout(timer)
  }, [value])
  const kind = number === undefined ? 'teams' : 'streamTeams'
  const result = useQuery({
    queryKey: [kind, me.telegramId, term, page],
    enabled: term === value,
    queryFn: ({ signal }) => api<Results>('/api/admin/directory?' + new URLSearchParams({
      kind, q: term, page: String(page),
    }), { signal }),
    retry: false, refetchInterval: false, refetchOnWindowFocus: false,
  })
  function change(text: string, nextPage = 0) {
    setQuery(text)
    setPage(nextPage)
    select(undefined)
  }
  const more = result.data?.more ?? (page + 1) * (result.data?.size ?? 15) < (result.data?.total ?? 0)
  return <div className="person-picker">
    <div className="person-query">
      <Search size={18} />
      <Input ref={input} aria-label="Название команды или ID" placeholder="Название команды или ID" autoComplete="off"
        value={query} maxLength={80} disabled={busy} onChange={e => change(e.target.value)} />
      {query && <button className="card-tool" aria-label="Очистить поиск" disabled={busy}
        onClick={() => { change(''); input.current?.focus() }}><X /></button>}
    </div>
    <div key={term + ':' + page} className="person-results" aria-live="polite">
      {value !== term || result.isLoading ? 'Ищем команды…' : result.error ? <>
        <span>{result.error.message}</span>
        <button onClick={() => result.refetch()}><RefreshCw size={16}/>Повторить поиск</button>
      </> : !result.data?.items.length ? 'Команд не найдено. Проверь название или ID.' :
        result.data.items.map(team => {
          const included = number !== undefined && team.flow === number
          const start = team.name.toLowerCase().indexOf(term.toLowerCase())
          const selected = chosen?.id === team.id
          return <button key={team.id} disabled={busy || included || (!!team.flow && !me.permissions.includes('streams.edit'))} aria-pressed={selected} onClick={() => select(selected ? undefined : team)}>
            <TeamMark name={team.name}/>
            <span className="person-info">
              <strong>{term && start >= 0 ? <>{team.name.slice(0, start)}<mark>{team.name.slice(start, start + term.length)}</mark>{team.name.slice(start + term.length)}</> : team.name}</strong>
              {team.owner && <small>{team.owner}</small>}
              {team.flow && <small>{included ? 'Уже в этом потоке' : 'Поток №' + team.flow}</small>}
            </span>
            {(selected || included) && <Check size={18}/>}
          </button>
        })}
    </div>
    <div className="pro-picker-footer">
      {chosen ? <p className="text-sm break-words">
        {number === undefined ? 'Добавить пользователя в «' + chosen.name + '»?' : chosen.flow ? 'Перенести «' + chosen.name + '» из потока №' + chosen.flow + ' в №' + number + '? Доступ к прежнему потоку заменится.'
          : 'Добавить «' + chosen.name + '» в поток №' + number + '?'}
      </p> : (page > 0 || more) && term === value ? <div className="flex items-center justify-between gap-2">
        <button className="secondary-button" disabled={busy || !page} onClick={() => change(query, page - 1)}>Назад</button>
        <small>Стр. {page + 1}</small>
        <button className="secondary-button" disabled={busy || !more} onClick={() => change(query, page + 1)}>Далее</button>
      </div> : null}
    </div>
    {error && <p role="alert" className="text-sm text-orange-300">{error}</p>}
    <button className="accent-button" disabled={!chosen || busy} onClick={() => chosen && add(chosen)}>
      <Check size={17}/>{number === undefined ? 'Добавить в команду' : chosen?.flow ? 'Перенести команду' : 'Добавить в поток'}
    </button>
  </div>
}

export function ProStreamPanel({ stream, fields, buttons, busy, run, error }: {
  stream: ProStream
  fields?: DetailFields
  buttons: Option[]
  busy: boolean
  error?: string
  run: (index: number, data?: { active?: boolean; teamId?: string; previousFlow?: number; value?: string }) => void
}) {
  const { me } = useHub()
  const manage = me.permissions.includes('streams.edit')
  const disabled = busy || !me.permissions.includes('streams.assign')
  const { number, active } = stream
  const get = (kind: string) => buttons.find(b => b.kind === kind)
  const toggle = get('toggle'), teams = get('teams'), devices = get('devices'), renew = get('renew'), remove = get('delete')
  const campus = get('campus')
  const addTeam = get('addteam'), addDevice = get('addDevice')
  const statusAction = active ? 'Закрыть поток' : 'Открыть поток'
  const StatusIcon = active ? LockKeyhole : LockKeyholeOpen
  if (stream.view === 'card' && fields) return <div className="pro-detail">
    <FieldList data={fields} busy={busy} save={(index, value) => run(index, { value })}
      status={<span className="ys-status" data-active={active}>{active ? 'Активен' : 'Неактивен'}</span>}
      header={<div className="pro-links">
        {teams && <button disabled={disabled} onClick={() => run(teams.index)}>
          <Users/><span>Команды <b>{stream.teams}</b><small>Пользователи · {stream.users}</small></span><ChevronRight/>
        </button>}
        {devices && <button disabled={disabled} onClick={() => run(devices.index)}>
          <Monitor/><span>Устройства <b>{stream.devices}</b><small>Подтверждённые</small></span><ChevronRight/>
        </button>}
      </div>}/>
    <div className="pro-controls">
      {campus && <button className="secondary-button" disabled={busy} onClick={() => run(campus.index)}>Campus · ресурсы</button>}
      {manage && renew && <button className="accent-button" disabled={disabled} onClick={() => run(renew.index)}>
        <RefreshCw size={17}/>Начать сбор продления
      </button>}
      {buttons.filter(b => b.kind === 'collection').map(b =>
        <button key={b.index} className="secondary-button" disabled={busy} onClick={() => run(b.index)}>
          <ChartNoAxesCombined size={17}/>{b.text.replace(/^📊\s*/, '')}
        </button>)}
      {manage && toggle && <Confirm title={statusAction + ' №' + number + '?'} run={() => run(toggle.index, { active: !active })}
        description={active ? 'Поток останется в списке. Все команды, подписки и устройства сохранятся. Новые команды можно будет добавить после открытия.'
          : 'Поток снова станет активным. В него можно будет добавлять команды.'}>
        <button className="secondary-button" disabled={disabled}><StatusIcon size={17}/>{statusAction}</button>
      </Confirm>}
      {manage && remove && <button className="secondary-button pro-delete" disabled={disabled} onClick={() => run(remove.index)}>
        <Trash2 size={17}/>Удалить поток
      </button>}
    </div>
  </div>
  if (stream.view === 'teams') return <div className="pro-subhead">
    <div><h2>Команды потока №{number}</h2>
      <p>Команды · {stream.teams} из {stream.capacity} <span>Пользователи · {stream.users}</span></p>
    </div>
    {addTeam && (active && stream.teams < stream.capacity ? <Dialog>
      <DialogTrigger className="accent-button" disabled={disabled}><Plus size={18}/>Добавить команду</DialogTrigger>
      <DialogContent className="pro-picker" aria-describedby={undefined}>
        <DialogTitle>Добавить команду в поток №{number}</DialogTitle>
        <TeamSearch number={number} busy={busy} error={error} add={team => run(addTeam.index, { teamId: team.id, previousFlow: team.flow })}/>
      </DialogContent>
    </Dialog> : <span className="muted text-sm">{active ? 'Все места заняты' : 'Чтобы добавить команду, открой поток'}</span>)}
  </div>
  if (stream.view === 'devices') return <div className="pro-subhead">
    <div><h2>Устройства потока №{number}</h2>
      <p>{stream.devices ? 'Подтверждено · ' + stream.devices : 'Пока нет подтверждённых устройств'}</p>
    </div>
    {addDevice && <button className="accent-button" disabled={disabled} onClick={() => run(addDevice.index)}>
      <Plus size={18}/>Добавить устройство
    </button>}
  </div>
}
