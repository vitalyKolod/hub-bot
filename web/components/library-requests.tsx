import { FormatTags, RequestPerson, RequestStatus, statuses } from './request-controls'
import { MatchNotice, usePackMatches } from './pack-matches'
import Link from 'next/link'
import { useMemo, useState, type ReactNode } from 'react'
import { useMutation, useQueryClient, useQuery, keepPreviousData } from '@tanstack/react-query'
import { formatGroups, formatName, requestedOnly } from '@/lib/request-formats'
import { CircleAlert, Users, Copy, ExternalLink, Inbox, Link2, Pencil, Plus, Send, ChevronLeft, ChevronRight, ArrowUpWideNarrow, ListFilter, Clock, Check, X, ArrowDownWideNarrow } from 'lucide-react'
import { api } from '@/lib/api'
import { parseRequestLinks, splitAddresses } from '@/lib/request-links'
import dynamic from 'next/dynamic'
import { post, count, useHub } from '@/lib/data'
import { Choice, SearchBox } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { useToast } from './toast'
import { packProductIcon, packTopicIcon } from './pack-icons'
import type { Library, LibraryControls } from './content-library'

export type RequestItem = {
  formats?: string[]
  packId?: string
  editable?: boolean; available?: string[]; unavailable?: string[]
  participants?: { author: string; note: string; formats?: string[] }[]
  id: string; author?: string; product: string; topic: string; status: keyof typeof statuses
  links: string[]; note: string; reply: string; version: string; createdAt: string
}
type FormProps = {
  data: Library; source?: string; item?: RequestItem; product?: string; topic?: string; onCreated?: () => void
}
const base = '/api/library/requests'
const queue = '/api/admin/library/requests'

const PackForm = dynamic(() => import('./pack-form').then(m => m.PackForm))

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
    <DialogTrigger aria-label={edit || props.source ? undefined : 'Запрос на загрузку'} className={edit || props.source ? 'secondary-button' : 'accent-button request-create'}>
      {edit ? <Pencil size={15}/> : <Plus size={17}/>}
      {edit ? 'Изменить' : props.source ? 'Запросить другой формат' : <span>Запрос<span> на загрузку</span></span>}
    </DialogTrigger>
    <DialogContent className="pack-dialog request-dialog" aria-describedby={undefined} showCloseButton={!busy}>
      <RequestEditor {...props} lock={lock} close={() => toggle(false)}/>
    </DialogContent>
  </Dialog>
}

function RequestEditor({ data, item, product, topic, lock, close, onCreated, source }: FormProps & {
  lock: (busy: boolean) => void; close: () => void
}) {
  const [initial] = useState(item)
  const service = initial?.product ?? (product !== 'all' ? product : undefined)
  const { team } = useHub()
  const [text, change] = useState(initial?.links.join('\n') ?? source ?? '')
  const [note, comment] = useState(initial?.note ?? '')
  const toast = useToast()
  const client = useQueryClient()
  const { links, invalid, repeats } = useMemo(() => parseRequestLinks(text), [text])
  const check = usePackMatches(links.length > 50 ? [] : links)
  const [help, showHelp] = useState(false)
  const [formats, setFormats] = useState<Record<string, string[]>>(() =>
    initial ? { [initial.links[0]]: initial.formats ?? [] } : {})
  const serviceOf = (link: string) => identify(link, data) ?? service ?? 'unassigned'
  const fresh = links.filter(link => {
    const match = check.matches.find(pack => pack.links.includes(link))
    return !match || requestedOnly(formats[link] ?? [], match).length > 0
  })
  const grouped = new Map<string, number>()
  for (const link of links.slice(0, 50)) {
    const id = serviceOf(link)
    grouped.set(id, (grouped.get(id) ?? 0) + 1)
  }
  const problem = invalid ? 'Проверь ссылку №' + invalid + '. Нужен полный адрес с https://'
    : links.length > 50 ? 'Оставь до 50 ссылок в одном запросе'
    : initial && links.length > 1 ? 'Для дополнительных ссылок создай новый запрос' : ''
  const save = useMutation({
    mutationFn: () => post<{created?: number; available?: number; pending?: number}>(base + (initial ? '/' + initial.id : '') + '?teamId=' + (team?.id ?? ''), {
      product: service, topic: initial ? '' : topic ?? '', version: initial?.version,
      links: fresh, note, byLink: Object.fromEntries(fresh.map(url => [url, requestedOnly(formats[url] ?? [], check.matches.find(m => m.links.includes(url)))])),
    }),
    onMutate: () => lock(true),
    onSuccess: async result => {
      await Promise.all([base,queue].map(path => client.invalidateQueries({queryKey:[path]})))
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
    <DialogTitle>{initial ? 'Изменить запрос' : 'Запрос на загрузку'}
      <button className="request-help" aria-label="Правила запроса" aria-expanded={help}
        onClick={() => showHelp(!help)}><CircleAlert size={18}/></button>
    </DialogTitle>
    {help && <small className="request-rules">Укажи ссылку на FullPack (полный пакет материалов) из конкретного источника подписки.
      Запросы со ссылкой только на часть файлов FullPack будут отклонены.</small>}
    {team && <small>Запрос увидит вся команда «{team.name}»</small>}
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
          {data.products.find(p => p.id === id)?.name ?? 'Подписка не определена'} <b>{n}</b></span>)}
        {repeats && <small>Повторы убраны</small>}
      </div> : <small>Вставь до 50 ссылок через пробел или с новой строки. На каждую создадим отдельный запрос.</small>}
      {check.failed && <small role="alert">Не удалось проверить совпадения. Проверим при отправке.</small>}
      {links.slice(0,50).map((link,index) => {
        const id = serviceOf(link)
        const match = check.matches.find(m => m.links.includes(link))
        const current = requestedOnly(formats[link] ?? [], match)
        return <fieldset className="request-formats" key={link}>
          <legend>{links.length > 1 ? (index+1) + '. ' + new URL(link).pathname : 'Приоритетное качество'}</legend>
          {match && <>
            <MatchNotice check={{...check, matches:[{...match,links:[link]}]}} data={data}/>
            <small>{match.formats?.length || match.unavailable?.length
              ? '✓ Загружено · × Нет у автора. Выбери нужные форматы из оставшихся.'
              : 'Качество не указано. Выбери нужные форматы, чтобы отправить запрос.'}</small>
          </>}
          {formatGroups(id).map(([group, values]) => <div key={group}>
            {group && <small>{group}</small>}
            {values.map(value => {
              const name = formatName(group, value)
              const checked = current.includes(name)
              const ready = match?.formats?.includes(name)
              const missing = match?.unavailable?.includes(name)
              return <button key={value} aria-pressed={checked} disabled={ready || missing}
                data-format={ready ? 'ready' : missing ? 'missing' : checked ? 'wanted' : undefined}
                aria-label={name + (ready ? ' — загружено' : missing ? ' — нет у автора' : '')}
                onClick={() => setFormats({ ...formats, [link]: checked ? current.filter(v => v !== name) : [...current, name] })}>
                <span className="quality-indicator" aria-hidden="true">{ready ? '✓' : missing ? '×' : null}</span>{value}
              </button>
            })}
          </div>)}
          {(grouped.get(id) ?? 0) > 1 && <button type="button" disabled={!current.length} className="apply-formats"
            onClick={() => setFormats({...formats,...Object.fromEntries(links.filter(l => serviceOf(l) === id).map(l =>
              [l, requestedOnly(current,check.matches.find(m => m.links.includes(l)))]))})}>
            Применить ко всем из этой подписки
          </button>}
        </fieldset>
      })}
    <label>Комментарий
      <Textarea value={note} onChange={e => comment(e.target.value)} maxLength={1500} rows={2}
        placeholder="Что ещё важно учесть?"/>
    </label>
    {save.error && <p role="alert">{save.error.message}</p>}
    <button className="accent-button" disabled={!fresh.length || !!problem || check.checking || save.isPending}
      onClick={() => save.mutate()}><Send size={16}/>{save.isPending ? 'Сохраняем…' : check.checking ? 'Проверяем ссылки…'
        : check.matches.length && !fresh.length ? 'Пак уже в библиотеке'
        : !initial && check.matches.length && links.length === 1 ? 'Отправить дополнительный запрос'
        : !initial && check.matches.length ? 'Отправить запросы · ' + fresh.length
        : initial ? 'Сохранить' : links.length > 1 ? 'Отправить ' + count(fresh.length,['запрос','запроса','запросов']) : 'Отправить запрос'}</button>
  </>
}

function RequestPeople({ item }: { item: RequestItem }) {
  const people = item.participants
  if (!people?.length) return <RequestPerson person={item} available={item.available} unavailable={item.unavailable}/>
  const active = item.status === 'new' || item.status === 'working'
  const entries = people.map((person, i) => <RequestPerson key={i} person={person}
    available={person.formats?.filter(v => item.available?.includes(v))}
    unavailable={person.formats?.filter(v => item.unavailable?.includes(v))}/>)
  if (people.length === 1) return entries[0]
  return <details className="request-people" open>
    <summary><Users size={16}/>{active ? 'Ждут пак' : 'Запрашивали'} <b>{people.length}</b><ChevronRight size={15}/></summary>
    {entries}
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

export function RequestList({ admin, data, list, compact, toolbar }: {
  admin: boolean; data: Library; list: boolean; compact: boolean; toolbar?: (controls: LibraryControls) => ReactNode
}) {
  const [filters, set] = useState({ status: 'all', product: 'all', q: '', sort: 'new', page: 0 })
  const { status, product, q, sort, page } = filters
  function filter(values: Partial<typeof filters>) {
    set(current => ({ ...current, page: 0, ...values }))
  }
  const { team, me } = useHub()
  const teamId = admin ? '' : team?.id ?? ''
  const path = admin ? queue : base
  const params = new URLSearchParams({ ...filters, teamId, page: String(page) })
  const rows = useQuery({
    queryKey: [path, me.telegramId, teamId, filters],
    queryFn: ({ signal }) => api<{ items: RequestItem[]; more: boolean }>(path + '?' + params, { signal }),
    placeholderData: keepPreviousData, refetchInterval: 15000, staleTime: 3000,
  })
  const products = Object.fromEntries(data.products.map(p => [p.id, p.name]))
  products.unassigned = 'Подписка не определена'
  const filtered = status !== 'all' || product !== 'all' || !!q
  const pageTo = (next: number) => {
    filter({ page: next })
    if (admin) window.scrollTo({ top: 0, behavior: 'instant' })
    else document.querySelector('.request-filters')?.scrollIntoView({ block: 'center' })
  }
  const statusOptions: Record<string, string> = { all: 'Все статусы', ...statuses }
  const StatusIcon = ({new: Inbox, working: Clock, done: Check, declined: X}[status] ?? ListFilter)
  const SortIcon = sort === 'new' ? ArrowDownWideNarrow : ArrowUpWideNarrow
  const search = <SearchBox label={admin ? compact ? 'Поиск' : 'Автор или ссылка' : 'Найти запрос'}
    value={q} delay={320} change={value => filter({ q: value.trim() })}/>
  const statusChoice = <Choice label={admin && compact ? 'Статус — ' + statusOptions[status] : 'Статус'}
    trigger={admin && compact ? <><StatusIcon size={16}/><span className="library-value">{statusOptions[status]}</span></> : undefined}
    options={statusOptions} value={status} change={status => filter({status})}/>
  return <>
    {toolbar ? toolbar({
      search, products, product, choose: product => filter({product}), secondary: statusChoice,
      selected: status !== 'all', clear: () => filter({status: 'all', product: 'all'}),
      sort: <Choice label="Сортировка запросов" value={sort} change={sort => filter({sort})}
        options={{new: 'Сначала новые', old: 'Сначала старые'}}
        trigger={<><SortIcon size={16}/><span className="library-value">{sort === 'new' ? 'Новые' : 'Старые'}</span></>}/>,
    }) : <div className="pack-filters request-filters">
      <div className="pack-search">{search}</div>
      <Choice label="Подписка" icon={packProductIcon} options={{all:'Все подписки',...products}} value={product} change={product => filter({product})}/>
      {statusChoice}
      <button className="secondary-button request-sort" onClick={() => filter({sort: sort === 'new' ? 'old' : 'new'})}>
        <ArrowDownWideNarrow size={16}/>{sort === 'new' ? 'Сначала новые' : 'Сначала старые'}
      </button>
    </div>}
    {rows.isLoading ? <PageSkeleton rows /> : !rows.data ? <ErrorState retry={() => rows.refetch()} message={rows.error?.message}/> :
      !rows.data.items.length ? <EmptyState art={filtered || page ? 'search' : 'requests'} title={filtered || page ? 'Запросов не найдено' : 'Запросов пока нет'}
        description={filtered ? 'Попробуй изменить фильтры.' : admin ? 'Новые запросы пользователей появятся здесь.' : 'Вставь ссылки на материалы через «Запрос на загрузку».'}/> :
      <div className="request-queue" data-layout={admin ? (list ? 'list' : 'grid') : undefined} aria-busy={rows.isPlaceholderData}>
        {rows.data.items.map(item => <article key={item.id} className="card request-item">
          <header><span>{packProductIcon(item.product)}{products[item.product] || item.product}</span>
            <span>{packTopicIcon(item.topic)}{item.topic}</span>
            {admin ? <RequestStatus item={item}/> : <strong data-status={item.status}>{statuses[item.status]}</strong>}
          </header>
          <small className="request-date">{new Date(item.createdAt).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}</small>
          <RequestPeople item={item}/>
          {admin && !!item.participants?.length && <FormatTags
            formats={item.available?.filter(v => !item.participants?.some(p => p.formats?.includes(v)))}
            unavailable={item.unavailable?.filter(v => !item.participants?.some(p => p.formats?.includes(v)))}/>}
          <RequestLinks links={item.links}/>
          {item.reply && <div className="request-answer"><strong><Inbox size={16}/>Ответ администратора</strong><p className="request-note">{item.reply}</p></div>}
          {(admin ? ['new','working'].includes(item.status) : item.editable || item.packId) && <footer>
            {!admin && item.packId && <Link className="accent-button" scroll={false} href={'/library?pack=' + item.packId}>Открыть пак</Link>}
            {!admin && item.editable && <RequestForm data={data} item={item}/>}
            {admin && item.links.length === 1 && ['new','working'].includes(item.status) &&
              <PackForm request={item} data={data} pack={data.packs.find(pack => pack.id === item.packId)} source={{ product: data.groups.some(g => g.product === item.product) ? item.product : '',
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
