import { MatchNotice, usePackMatches } from './pack-matches'
import Link from 'next/link'
import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient, useQuery, keepPreviousData } from '@tanstack/react-query'
import { formatGroups, formatName, needsRequest } from '@/lib/request-formats'
import { CircleAlert, Users, Copy, ExternalLink, Inbox, Link2, Pencil, Plus, Send, ChevronLeft, ChevronRight, ArrowDownWideNarrow } from 'lucide-react'
import { api } from '@/lib/api'
import { parseRequestLinks, splitAddresses } from '@/lib/request-links'
import { PackForm } from './pack-form'
import { post, count } from '@/lib/data'
import { Choice, SearchBox } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { useToast } from './toast'
import { packProductIcon, packTopicIcon } from './pack-icons'
import type { Library } from './content-library'

const statuses = { new: 'Новый', working: 'В работе', done: 'Готово', declined: 'Отклонён' }
const labels = (values: string[]) => Object.fromEntries(values.map(v => [v,v]))
export type RequestItem = {
  formats?: string[]
  packId?: string
  participants?: { author: string; note: string }[]
  id: string; author?: string; product: string; topic: string; status: keyof typeof statuses
  links: string[]; note: string; reply: string; version: string; createdAt: string
}
type FormProps = {
  data: Library; item?: RequestItem; admin?: boolean; product?: string; topic?: string; onCreated?: () => void
}
const base = '/api/library/requests'
const queue = '/api/admin/library/requests'

export function useRequestSummary(admin: boolean) {
  return useQuery({
    queryKey: [queue, 'summary'], enabled: admin, refetchInterval: 15000,
    queryFn: ({ signal }) => api<{ fresh: number }>(queue + '?summary=1', { signal }),
  })
}

function identify(link: string, data: Library) {
  const host = new URL(link).hostname.replace(/\.$/, '')
  return Object.entries(data.requestDomains ?? {}).find(([domain]) => host === domain || host.endsWith('.' + domain))?.[1]
}

export function RequestForm(props: FormProps) {
  const [open, toggle] = useState(false)
  const [busy, lock] = useState(false)
  const edit = props.item
  return <Dialog open={open} onOpenChange={v => { if (!busy) toggle(v) }}>
    <DialogTrigger aria-label={edit ? undefined : 'Запрос на загрузку'} className={edit ? 'secondary-button' : 'accent-button request-create'}>
      {edit ? <Pencil size={15}/> : <Plus size={17}/>}
      {edit ? props.admin ? 'Обработать' : 'Изменить' : <span>Запрос<span> на загрузку</span></span>}
    </DialogTrigger>
    <DialogContent className="pack-dialog request-dialog" aria-describedby={undefined} showCloseButton={!busy}>
      <RequestEditor {...props} lock={lock} close={() => toggle(false)}/>
    </DialogContent>
  </Dialog>
}

function RequestEditor({ data, admin, item, product, topic, lock, close, onCreated }: FormProps & {
  lock: (busy: boolean) => void; close: () => void
}) {
  const [initial] = useState(item)
  const service = initial?.product ?? (product !== 'all' ? product : undefined)
  const choices = admin && service && data.topics[service]
    ? data.topics[service] : [...new Set(Object.values(data.topics).flat())]
  const [kind, select] = useState(initial?.topic ?? topic ?? 'auto')
  const [text, change] = useState(initial?.links.join('\n') ?? '')
  const [note, comment] = useState((admin ? initial?.reply : initial?.note) ?? '')
  const [status, setStatus] = useState<string>(initial?.status ?? 'new')
  const toast = useToast()
  const client = useQueryClient()
  const { links, invalid, repeats } = useMemo(() => parseRequestLinks(text), [text])
  const check = usePackMatches(admin || links.length > 50 ? [] : links)
  const [help, showHelp] = useState(false)
  const [formats, setFormats] = useState<Record<string, string[]>>(() =>
    initial ? { [initial.product]: initial.formats ?? [] } : {})
  const serviceOf = (link: string) => identify(link, data) ?? service ?? 'unassigned'
  const fresh = links.filter(link => {
    const match = check.matches.find(pack => pack.links.includes(link))
    return !match || needsRequest(formats[serviceOf(link)] ?? [], match.formats ?? [])
  })
  const grouped = new Map<string, number>()
  for (const link of links.slice(0, 50)) {
    const id = serviceOf(link)
    grouped.set(id, (grouped.get(id) ?? 0) + 1)
  }
  const problem = invalid ? 'Проверь ссылку №' + invalid + '. Нужен полный адрес с https://'
    : links.length > 50 ? 'Оставь до 50 ссылок в одном запросе'
    : initial && !admin && initial.links.length === 1 && links.length > 1 ? 'Для дополнительных ссылок создай новый запрос' : ''
  const save = useMutation({
    mutationFn: () => post<{created?: number; available?: number; pending?: number}>((admin ? queue : base) + (initial ? '/' + initial.id : ''), {
      product: service, topic: admin || (!initial && kind !== 'auto') ? kind : '', version: initial?.version,
      ...(admin ? { status, reply: note } : { links: fresh, note, formats }),
    }),
    onMutate: () => lock(true),
    onSuccess: async result => {
      await Promise.all([base,queue,...(admin ? ['/api/admin/inbox'] : [])].map(path => client.invalidateQueries({queryKey:[path]})))
      toast(initial ? 'Запрос обновлён' : [
        result.created && 'Отправлено: ' + result.created,
        result.available && 'Уже в библиотеке: ' + result.available,
        result.pending && 'Уже в твоих запросах: ' + result.pending,
      ].filter(Boolean).join(' · ') || 'Запрос отправлен')
      close()
      if (result.created !== 0 || result.pending) onCreated?.()
    },
    onSettled: () => lock(false),
  })
  return <>
    <DialogTitle>{admin ? 'Обработка запроса' : initial ? 'Изменить запрос' : 'Запрос на загрузку'}
      {!admin && <button className="request-help" aria-label="Правила запроса" aria-expanded={help}
        onClick={() => showHelp(!help)}><CircleAlert size={18}/></button>}
    </DialogTitle>
    {help && <small className="request-rules">Укажи ссылку на FullPack (полный пакет материалов) из конкретного источника подписки.
      Запросы со ссылкой только на часть файлов FullPack будут отклонены.</small>}
    {admin && service && <div className="request-service">
      {packProductIcon(service)}{data.products.find(p => p.id === service)?.name ?? 'Без привязки'}
    </div>}
    {admin && <Choice label="Выбери тему" value={kind} change={select} icon={packTopicIcon} options={labels(choices)}/>}
    {admin && initial ? <>
      <RequestPeople item={initial}/>
      <RequestLinks links={initial.links}/>
      {initial.packId && <small>После добавления форматов в пак подтверди статус «Готово».</small>}
      <label>Статус<Choice label="Статус запроса" value={status} options={statuses} change={setStatus}/></label>
    </> : <>
      <label className="request-input">Ссылки на материалы
        <Textarea value={text} onChange={e => change(e.target.value)} rows={4}
          onPaste={event => {
            const pasted = event.clipboardData.getData('text')
            if (pasted.length > 105000) return
            const addresses = splitAddresses(pasted)
            if (addresses.length < 2 || !addresses.every(url => /^https:\/\//i.test(url))) return
            event.preventDefault()
            const input = event.currentTarget
            input.setRangeText(addresses.join('\n'), input.selectionStart, input.selectionEnd, 'end')
            change(input.value)
          }} maxLength={105000} spellCheck={false}
          placeholder={'https://procontent.com/…\nhttps://sundayscreens.com/…'} />
      </label>
      {problem ? <p role="alert">{problem}</p> : links.length ? <div className="request-detected" aria-live="polite">
        {[...grouped].map(([id, n]) => <span key={id}>{packProductIcon(id)}
          {data.products.find(p => p.id === id)?.name ?? 'Без привязки'} <b>{n}</b></span>)}
        {repeats && <small>Повторы убраны</small>}
      </div> : <small>Вставь до 50 ссылок через пробел или с новой строки. На каждую создадим отдельный запрос.</small>}
      <MatchNotice check={check} data={data}/>
      {!!check.matches.length && <small>Нужен другой формат? Выбери его ниже и отправь дополнительный запрос.</small>}
      {(grouped.size ? [...grouped.keys()] : service ? [service] : []).map(id =>
        <fieldset className="request-formats" key={id}>
          <legend>Приоритетное качество{grouped.size > 1 && ' · ' + (data.products.find(p => p.id === id)?.name ?? 'Без привязки')}</legend>
          {formatGroups(id).map(([group, values]) => <div key={group}>
            {group && <small>{group}</small>}
            {values.map(value => {
              const name = formatName(group, value)
              const current = formats[id] ?? []
              const checked = current.includes(name)
              return <button key={value} aria-pressed={checked} aria-label={name}
                onClick={() => setFormats({ ...formats, [id]: checked ? current.filter(v => v !== name) : [...current, name] })}>
                {value}
              </button>
            })}
          </div>)}
        </fieldset>)}
    </>}
    <label>{admin ? 'Общий ответ по этой ссылке' : 'Комментарий'}
      <Textarea value={note} onChange={e => comment(e.target.value)} maxLength={1500} rows={2}
        placeholder={admin ? 'Где найти материалы или что нужно уточнить' : 'Что ещё важно учесть?'}/>
    </label>
    {save.error && <p role="alert">{save.error.message}</p>}
    <button className="accent-button" disabled={(admin && !choices.includes(kind)) || (!admin && (!fresh.length || !!problem || check.checking)) || save.isPending}
      onClick={() => save.mutate()}><Send size={16}/>{save.isPending ? 'Сохраняем…' : check.checking ? 'Проверяем ссылки…'
        : check.matches.length && !fresh.length ? 'Уже в библиотеке'
        : !initial && check.matches.length && links.length === 1 ? 'Отправить дополнительный запрос'
        : !initial && check.matches.length ? 'Отправить запросы · ' + fresh.length
        : initial ? 'Сохранить' : links.length > 1 ? 'Отправить ' + count(fresh.length,['запрос','запроса','запросов']) : 'Отправить запрос'}</button>
  </>
}

function RequestPeople({ item }: { item: RequestItem }) {
  const people = item.participants
  if (!people?.length) return <>
    {!!item.formats?.length && <p className="request-note">{item.formats.join(', ')}</p>}
    {item.author && <small>{item.author}</small>}
    {item.note && <p className="request-note">{item.note}</p>}
  </>
  const active = item.status === 'new' || item.status === 'working'
  return <details className="request-people" open={people.length === 1}>
    <summary><Users size={16}/>{active ? 'Ждут пак' : 'Запрашивали'} <b>{people.length}</b><ChevronRight size={15}/></summary>
    {people.map(({ author, note }, i) => <div key={i}>
      <small>{author}</small>
      {note && <p className="request-note">{note}</p>}
    </div>)}
  </details>
}

function RequestLinks({ links }: { links: string[] }) {
  const toast = useToast()
  const single = links.length === 1
  const copy = single ? 'Копировать ссылку' : 'Копировать все'
  return <div className="request-links" data-single={single}>
    <div>{!single && <><Link2 size={16}/>{count(links.length,['ссылка','ссылки','ссылок'])}</>}
      <button title={copy} aria-label={copy} onClick={async () => {
        try { await navigator.clipboard.writeText(links.join('\n')); toast(single ? 'Ссылка скопирована' : 'Ссылки скопированы') }
        catch { toast('Не удалось скопировать ссылку') }
      }}><Copy size={16}/>{!single && copy}</button>
    </div>
    <ol>{links.map(url => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer" title={url}>
      <span><small>{new URL(url).hostname}</small>{url.replace(/^https?:\/\/[^/]+\/?/i, '') || url}</span><ExternalLink size={15}/></a></li>)}</ol>
  </div>
}

export function RequestList({ admin, data, list, layoutSwitch }: {
  admin: boolean; data: Library; list: boolean; layoutSwitch: ReactNode
}) {
  const [filters, set] = useState({ status: 'all', product: 'all', topic: 'all', q: '', sort: 'new', page: 0 })
  const { status, product, topic, q, sort, page } = filters
  function filter(values: Partial<typeof filters>) {
    set(current => ({ ...current, page: 0, ...values }))
  }
  const path = admin ? queue : base
  const params = new URLSearchParams({ ...filters, page: String(page) })
  const rows = useQuery({
    queryKey: [path, filters],
    queryFn: ({ signal }) => api<{ items: RequestItem[]; more: boolean }>(path + '?' + params, { signal }),
    placeholderData: keepPreviousData, refetchInterval: 15000, staleTime: 3000,
  })
  const products = Object.fromEntries(data.products.map(p => [p.id, p.name]))
  products.unassigned = 'Без привязки'
  const topics = labels([...new Set(Object.values(data.topics).flat())])
  const filtered = status !== 'all' || product !== 'all' || topic !== 'all' || !!q
  const pageTo = (next: number) => {
    filter({ page: next })
    document.querySelector('.request-filters')?.scrollIntoView({ block: 'center' })
  }
  return <>
    <div className="pack-filters request-filters">
      <div className="pack-search">
        <SearchBox label={admin ? 'Автор или ссылка' : 'Найти запрос'} value={q} delay={320} change={value => filter({ q: value.trim() })}/>
        {layoutSwitch}
      </div>
      <Choice label="Подписка" icon={packProductIcon} options={{all:'Все подписки',...products}} value={product} change={product => filter({product})}/>
      <Choice label="Статус" options={{all:'Все статусы',...statuses}} value={status} change={status => filter({status})}/>
      <Choice label="Тип материала" icon={packTopicIcon} options={{all:'Все типы',...topics}} value={topic} change={topic => filter({topic})}/>
      <button className="secondary-button request-sort" onClick={() => filter({sort: sort === 'new' ? 'old' : 'new'})}>
        <ArrowDownWideNarrow size={16}/>{sort === 'new' ? 'Сначала новые' : 'Сначала старые'}
      </button>
    </div>
    {rows.isLoading ? <PageSkeleton rows /> : !rows.data ? <ErrorState retry={() => rows.refetch()} message={rows.error?.message}/> :
      !rows.data.items.length ? <EmptyState title={filtered || page ? 'Запросов не найдено' : 'Запросов пока нет'}
        description={filtered ? 'Попробуй изменить фильтры.' : admin ? 'Новые запросы пользователей появятся здесь.' : 'Вставь ссылки на материалы через «Запрос на загрузку».'}/> :
      <div className="request-queue" data-layout={admin ? (list ? 'list' : 'grid') : undefined} aria-busy={rows.isPlaceholderData}>
        {rows.data.items.map(item => <article key={item.id} className="card request-item">
          <header><span>{packProductIcon(item.product)}{products[item.product] || item.product}</span>
            <span>{packTopicIcon(item.topic)}{item.topic}</span>
            <strong data-status={item.status}>{statuses[item.status]}</strong>
          </header>
          <small>{new Date(item.createdAt).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}</small>
          <RequestPeople item={item}/>
          <RequestLinks links={item.links}/>
          {item.reply && <div className="request-answer"><strong><Inbox size={16}/>Ответ администратора</strong><p className="request-note">{item.reply}</p></div>}
          {!admin && item.status === 'done' && item.packId && <footer>
            <Link className="accent-button" scroll={false} href={'/library?pack=' + item.packId}>Открыть пак</Link>
          </footer>}
          {(admin || item.status === 'new') && <footer>
            <RequestForm data={data} item={item} admin={admin}/>
            {admin && item.links.length === 1 && ['new','working'].includes(item.status) &&
              <PackForm data={data} pack={data.packs.find(pack => pack.id === item.packId)} source={{ product: data.groups.some(g => g.product === item.product) ? item.product : '',
                url: item.links[0], topic: item.topic }}/>}
          </footer>}
        </article>)}
      </div>}
    {(page > 0 || rows.data?.more) && <nav className="request-pages" aria-label="Страницы запросов">
      <button className="secondary-button" disabled={!page || rows.isFetching} onClick={() => pageTo(page - 1)}><ChevronLeft size={16}/>Назад</button>
      <span>{page + 1}</span>
      <button className="secondary-button" disabled={!rows.data?.more || rows.isFetching} onClick={() => pageTo(page + 1)}>Дальше<ChevronRight size={16}/></button>
    </nav>}
  </>
}
