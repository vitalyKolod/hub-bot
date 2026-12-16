import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, ExternalLink, Inbox, Link2, Pencil, Plus, Send } from 'lucide-react'
import { post, count } from '@/lib/data'
import { Choice, SearchBox } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { EmptyState } from './ui'
import { useToast } from './toast'
import { packProductIcon, packTopicIcon } from './pack-icons'
import type { Library } from './content-library'

const statuses = { new: 'Новый', working: 'В работе', done: 'Готово', declined: 'Отклонён' }
const labels = (values: string[]) => Object.fromEntries(values.map(v => [v,v]))
export type RequestItem = {
  id: string; author?: string; product: string; topic: string; status: keyof typeof statuses
  links: string[]; note: string; reply: string; version: string; createdAt: string
}
type FormProps = {
  data: Library; item?: RequestItem; admin?: boolean; product?: string; topic?: string; onCreated?: () => void
}
const base = '/api/library/requests'
const queue = '/api/admin/library/requests'

export function RequestForm(props: FormProps) {
  const [open, toggle] = useState(false)
  const [busy, lock] = useState(false)
  const edit = props.item
  return <Dialog open={open} onOpenChange={v => { if (!busy) toggle(v) }}>
    <DialogTrigger className={edit ? 'secondary-button' : 'accent-button request-create'}>
      {edit ? <Pencil size={15}/> : <Plus size={17}/>}
      {edit ? props.admin ? 'Обработать' : 'Изменить' : 'Запрос на загрузку'}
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
  const [service, setService] = useState(initial?.product ?? (product && product !== 'all' ? product :
    data.products.length === 1 ? data.products[0].id : ''))
  const choices = data.topics[service] ?? []
  const [kind, select] = useState(initial?.topic ?? (topic && topic !== 'all' ? topic : choices.length === 1 ? choices[0] : ''))
  const [text, change] = useState(initial?.links.join('\n') ?? '')
  const [note, comment] = useState((admin ? initial?.reply : initial?.note) ?? '')
  const [status, setStatus] = useState<string>(initial?.status ?? 'new')
  const toast = useToast()
  const client = useQueryClient()
  const raw = text.trim().split(/\s+/).filter(Boolean)
  const invalid = raw.findIndex(s => {
    if (!/^https:\/\//i.test(s) || s.length > 2048 || !URL.canParse(s)) return true
    const url = new URL(s)
    return !!(url.username || url.password)
  })
  const links = invalid < 0 ? [...new Set(raw.map(s => new URL(s).href))] : []
  const save = useMutation({
    mutationFn: () => post((admin ? queue : base) + (initial ? '/' + initial.id : ''), {
      product: service, topic: kind, version: initial?.version,
      ...(admin ? { status, reply: note } : { links, note }),
    }),
    onMutate: () => lock(true),
    onSuccess: async () => {
      await Promise.all([base,queue].map(path => client.invalidateQueries({queryKey:[path]})))
      toast(initial ? 'Запрос обновлён' : 'Запрос отправлен')
      close()
      onCreated?.()
    },
    onSettled: () => lock(false),
  })
  return <>
    <DialogTitle>{admin ? 'Обработка запроса' : initial ? 'Изменить запрос' : 'Запрос на загрузку'}</DialogTitle>
    <div className="request-selects">
      {admin ? <div className="request-service">{packProductIcon(service)}{data.products.find(p => p.id === service)?.name}</div>
        : <Choice label="Выбери подписку" options={Object.fromEntries(data.products.map(p => [p.id,p.name]))}
          icon={packProductIcon} value={service} change={id => {
            setService(id)
            const options = data.topics[id]
            if (!options.includes(kind)) select(options.length === 1 ? options[0] : '')
          }}/>}
      {service ? <Choice label="Выбери тему" value={kind} change={select} icon={packTopicIcon} options={labels(choices)}/>
        : <span className="muted text-sm">Сначала выбери подписку</span>}
    </div>
    {admin && initial ? <>
      <small>{initial.author}</small>
      <RequestLinks links={initial.links}/>
      {initial.note && <p className="request-note">{initial.note}</p>}
      <label>Статус<Choice label="Статус запроса" value={status} options={statuses} change={setStatus}/></label>
    </> : <label>Ссылки на материалы
      <Textarea value={text} onChange={e => change(e.target.value)} rows={6} placeholder={'https://storyloop.com/downloads/…\nhttps://storyloop.com/downloads/…'}/>
      {invalid >= 0 ? <p role="alert">Проверь ссылку №{invalid + 1}. Нужен полный адрес с https://</p>
        : links.length > 50 ? <p role="alert">Оставь до 50 ссылок в одном запросе</p>
        : <small>{links.length ? 'Ссылок ' + links.length + ' из 50' + (links.length < raw.length ? ' · Повторы убраны' : '')
          : 'До 50 ссылок через пробел или с новой строки'}</small>}
    </label>}
    <label>{admin ? 'Ответ пользователю' : 'Комментарий и формат'}
      <Textarea value={note} onChange={e => comment(e.target.value)} maxLength={1500} rows={3}
        placeholder={admin ? 'Где найти материалы или что нужно уточнить' : 'Например, нужны PSD с отдельными слоями'}/>
    </label>
    {save.error && <p role="alert">{save.error.message}</p>}
    <button className="accent-button" disabled={!choices.includes(kind) || (!admin && (!links.length || links.length > 50)) || save.isPending}
      onClick={() => save.mutate()}><Send size={16}/>{save.isPending ? 'Сохраняем…' : initial ? 'Сохранить' : 'Отправить запрос'}</button>
  </>
}

function RequestLinks({ links }: { links: string[] }) {
  const toast = useToast()
  return <div className="request-links">
    <div><Link2 size={16}/>{count(links.length,['ссылка','ссылки','ссылок'])}
      <button onClick={async () => {
        try { await navigator.clipboard.writeText(links.join('\n')); toast('Ссылки скопированы') }
        catch { toast('Не удалось скопировать ссылки') }
      }}><Copy size={14}/>Копировать все</button>
    </div>
    <ol>{links.map(url => <li key={url}><a href={url} target="_blank" rel="noopener noreferrer" title={url}>
      <span><small>{new URL(url).hostname}</small>{new URL(url).pathname.split('/').filter(Boolean).pop() || url}</span><ExternalLink size={14}/></a></li>)}</ol>
  </div>
}

export function RequestList({ admin, data, rows }: { admin: boolean; data: Library; rows: RequestItem[] }) {
  const [status, setStatus] = useState('all')
  const [product, choose] = useState('all')
  const [topic, select] = useState('all')
  const [q, search] = useState('')
  const products = Object.fromEntries(data.products.map(p => [p.id,p.name]))
  const items = rows.filter(r => (status === 'all' || status === r.status) && (product === 'all' || product === r.product) &&
    (topic === 'all' || topic === r.topic) && [r.author,r.note,r.reply,r.topic,...r.links].join(' ').toLowerCase().includes(q.toLowerCase().trim()))
  return <>
    {!!rows.length && <div className="pack-filters">
      <SearchBox label="Найти запрос" value={q} change={search}/>
      <Choice label="Статус" options={{all:'Все статусы',...statuses}} value={status} change={setStatus}/>
      <Choice label="Подписка" icon={packProductIcon} options={{all:'Все подписки',...products}} value={product} change={choose}/>
      <Choice label="Тема" icon={packTopicIcon} options={{all:'Все темы',...labels([...Object.values(data.topics).flat(),...rows.map(r=>r.topic)])}} value={topic} change={select}/>
    </div>}
    {!items.length && <EmptyState title={rows.length ? 'Запросов не найдено' : 'Запросов пока нет'}
      description={rows.length ? 'Попробуй изменить фильтры.' : admin ? 'Новые запросы пользователей появятся здесь.' : 'Вставь ссылки на материалы и укажи нужный формат.'}/>}
    {items.map(item => <article key={item.id} className="card request-item">
      <header><span>{packProductIcon(item.product)}{products[item.product] || item.product}</span>
        <span>{packTopicIcon(item.topic)}{item.topic}</span>
        <strong data-status={item.status}>{statuses[item.status]}</strong>
      </header>
      <small>{item.author && item.author + ' · '}{new Date(item.createdAt).toLocaleString('ru-RU',{dateStyle:'medium',timeStyle:'short'})}</small>
      {item.note && <p className="request-note">{item.note}</p>}
      <RequestLinks links={item.links}/>
      {item.reply && <div className="request-answer"><strong><Inbox size={16}/>Ответ администратора</strong><p className="request-note">{item.reply}</p></div>}
      {(admin || item.status === 'new') && <RequestForm data={data} item={item} admin={admin}/>}
    </article>)}
  </>
}
