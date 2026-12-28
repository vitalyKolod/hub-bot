import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Check, X, MessageSquare, UserRound } from 'lucide-react'
import { post } from '@/lib/data'
import { formatGroups, formatName, unavailableReason, type Availability } from '@/lib/request-formats'
import type { RequestItem } from './library-requests'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { Textarea } from './ui/textarea'
import { useToast } from './toast'

export const statuses = { new: 'Новый', working: 'В работе', done: 'Готово', declined: 'Отклонён' }

export function RequestStatus({ item }: {item: RequestItem}) {
  const [open, toggle] = useState(false)
  const [reason, setReason] = useState('')
  const [declining, decline] = useState(false)
  const client = useQueryClient()
  const toast = useToast()
  const path = '/api/admin/library/requests'
  const save = useMutation({
    mutationFn: (status: 'new'|'working'|'declined') => post(path + '/' + item.id, {
      status, product: item.product, topic: item.topic, version: item.version,
      reply: status === 'declined' ? reason.trim() : item.reply,
    }),
    onSuccess: () => { toggle(false); toast('Статус обновлён') },
    onSettled: () => Promise.all([path,'/api/library/requests','/api/admin/inbox'].map(key => client.invalidateQueries({queryKey:[key]}))),
  })
  if (item.status === 'declined' || item.status === 'done') return <strong data-status={item.status}>{statuses[item.status]}</strong>
  return <Popover open={open} onOpenChange={v => {
    if (save.isPending) return
    if (v) { decline(false); setReason(unavailableReason); save.reset() }
    toggle(v)
  }}>
    <PopoverTrigger className="request-state" data-status={item.status} aria-label={'Статус запроса · ' + statuses[item.status]}>
      {statuses[item.status]}<ChevronDown size={14}/>
    </PopoverTrigger>
    <PopoverContent className="request-state-menu" align="end" sideOffset={6} collisionPadding={12}
      aria-label="Статус запроса" data-reason={declining}>
      {declining ? <>
        <label>Причина отклонения
          <Textarea value={reason} onChange={event => setReason(event.target.value)} rows={4} maxLength={1500}
            placeholder="Что сообщить тем, кто ждёт пак?" autoFocus disabled={save.isPending}/>
        </label>
        <div>
          <button disabled={save.isPending} onClick={() => decline(false)}>Назад</button>
          <button disabled={save.isPending || !reason.trim()} onClick={() => save.mutate('declined')}>
            {save.isPending ? 'Отправляем…' : 'Отклонить и отправить'}
          </button>
        </div>
      </> : <>
        {(['new','working'] as const).map(status => <button key={status} data-status={status}
          aria-pressed={status === item.status} disabled={save.isPending}
          onClick={() => status === item.status ? toggle(false) : save.mutate(status)}>
          {statuses[status]}{status === item.status && <Check size={15}/>}
        </button>)}
        <button data-status="declined" disabled={save.isPending} onClick={() => decline(true)}>Отклонить</button>
      </>}
      {save.error && <p role="alert">{save.error.message}</p>}
    </PopoverContent>
  </Popover>
}

export function FormatTags({ formats = [], unavailable = [], requested = [] }: Availability & { requested?: string[] }) {
  const groups = [
    ['ready','Загружено',formats], ['wanted','Запрошено',requested.filter(v => !formats.includes(v) && !unavailable.includes(v))],
    ['missing','Нет у автора',unavailable],
  ] as const
  return <>{groups.map(([state,title,items]) => items.length ? <div className="format-tags" key={state}>
    <small>{title}</small>{items.map(v => <span key={v} data-format={state}>{v}</span>)}
  </div> : null)}</>
}

export function PackQualities({ product, formats = [], unavailable = [] }: Availability & { product: string }) {
  const unknown = !formats.length && !unavailable.length
  return <section className="pack-qualities" aria-label="Качество">
    <strong>Качество</strong>
    {unknown && <small>Качество не указано. Ниже все варианты подписки.</small>}
    {formatGroups(product).map(([group, values]) => <div key={group} className="pack-quality-row">
      {group && <small>{group}</small>}
      {values.map(value => {
        const name = formatName(group, value)
        const ready = formats.includes(name)
        const missing = unavailable.includes(name)
        const status = ready ? 'Загружено' : missing ? 'Нет у автора' : 'Не указано'
        return <span key={name} data-format={ready ? 'ready' : missing ? 'missing' : undefined} title={status}>
          {ready ? <Check size={14}/> : missing ? <X size={14}/> : null}
          {value}<span className="sr-only"> — {status}</span>
        </span>
      })}
    </div>)}
    {!unknown && <small>✓ Загружено · × Нет у автора · Серым отмечены непроверенные форматы</small>}
  </section>
}

export function PackFormats({ product, value, change, request }: {
  product: string; value: Required<Availability>; change: (next: Required<Availability>) => void; request?: RequestItem
}) {
  const wanted = new Set(request?.participants?.flatMap(p => p.formats ?? []) ?? request?.formats)
  const [mode, setMode] = useState<keyof Availability>('formats')
  function mark(name: string) {
    const next = { formats: value.formats.filter(v => v !== name), unavailable: value.unavailable.filter(v => v !== name) }
    if (!value[mode].includes(name)) next[mode].push(name)
    change(next)
  }
  return <fieldset className="pack-quality">
    <legend className="sr-only">Качество</legend>
    <div className="quality-heading">
      <strong aria-hidden="true">Качество</strong>
      <div className="quality-mode" role="group" aria-label="Как отметить формат">
        <button type="button" aria-pressed={mode === 'formats'} onClick={() => setMode('formats')}><Check size={14}/>Загружено</button>
        <button type="button" aria-pressed={mode === 'unavailable'} onClick={() => setMode('unavailable')}><X size={14}/>Нет в оригинале</button>
      </div>
    </div>
    {formatGroups(product).map(([group, values]) => <div key={group} className="quality-group" data-count={values.length}>
      {group && <small>{group}</small>}
      <div className="pack-chips">{values.map(v => {
        const name = formatName(group, v)
        const state = value.formats.includes(name) ? 'ready' : value.unavailable.includes(name) ? 'missing' : wanted.has(name) ? 'wanted' : undefined
        const label = state === 'ready' ? 'Загружено' : state === 'missing' ? 'Нет у автора' : state === 'wanted' ? 'Запрошено' : 'Не отмечено'
        const action = value[mode].includes(name) ? 'Снять отметку' : mode === 'formats' ? 'Загружено' : 'Нет у автора'
        return <button key={name} type="button" data-format={state} aria-label={name + ' — ' + label}
          aria-pressed={value[mode].includes(name)} title={action} onClick={() => mark(name)}>
          <span className="quality-indicator" aria-hidden="true">
            {state === 'ready' ? <Check/> : state === 'missing' ? <X/> : null}
          </span>
          {v}
        </button>
      })}</div>
    </div>)}
  </fieldset>
}

export function RequestPerson({ person, available, unavailable }: {
  person: Pick<RequestItem, 'author' | 'note' | 'formats'>
  available?: string[]
  unavailable?: string[]
}) {
  const { author, formats, note } = person
  return <div className="request-person">
    {author && <div className="request-author"><UserRound size={14}/>{author}</div>}
    <FormatTags requested={formats} formats={available} unavailable={unavailable}/>
    {note?.trim() && <div className="request-comment">
      <span><MessageSquare size={13} aria-hidden="true"/>Комментарий</span>
      <p className="request-note">{note}</p>
    </div>}
  </div>
}

export function RequestSummary({ request }: { request: RequestItem }) {
  return <section className="quality-panel">
    <div className="quality-status">Статус запроса<RequestStatus item={request}/></div>
    {(request.participants?.length ? request.participants : [request]).map((person,i) =>
      <RequestPerson key={i} person={person} available={person.formats?.filter(v => request.available?.includes(v))}
        unavailable={person.formats?.filter(v => request.unavailable?.includes(v))}/>)}
  </section>
}
