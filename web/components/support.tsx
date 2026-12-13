'use client'
import { api } from '@/lib/api'
import { type ClipboardEvent, type PointerEvent, Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import Image from 'next/image'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  CreditCard,
  KeyRound,
  UsersRound,
  Settings2,
  MessageCircleMore,
  ChevronRight,
  Send,
  MessageCircle,
  Paperclip,
  X,
  Headphones,
  Check,
  CheckCheck,
  Reply,
  Maximize2,
} from 'lucide-react'
import { UserAvatar } from './user-avatar'
import { useHub, useAction, useData, post, date, useProducts } from '@/lib/data'
import { authHeader } from '@/lib/telegram'
import type { Conversation, SupportMessage } from '@/lib/types'
import { Heading } from './dashboard'
import { ErrorState, PageSkeleton } from './ui'
import { CopyId, FileButton, encodeFile } from './flow'
import { Choice, Confirm, SearchBox } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { ProductLogo } from './subscription-card'
import { useToast } from './toast'
import { Voice } from './voice'
import { SupportCount } from './inbox'
import { Contact } from './contact'
type Topics = { categories: Record<string, string>; issues: Record<string, Record<string, string>> }
const base = (admin: boolean) => (admin ? '/api/admin/support' : '/api/support/conversations')
const route = (admin: boolean) => (admin ? '/admin/support' : '/support')
const clean = (v: string) => v.replace(/^[^\p{L}\p{N}]+/u, '')
const labels = (o: Record<string, string>) =>
  Object.fromEntries(Object.entries(o).map(([v, s]) => [v, clean(s)]))
function topic(t: Conversation, data?: Topics) {
  return clean(
    data?.issues[t.category || '']?.[t.subcategory || ''] ||
      data?.categories[t.category || ''] ||
      'Обращение',
  )
}
function TicketLogo({ ticket, admin = false }: { ticket: Conversation; admin?: boolean }) {
  const id =
    ticket.productId ||
    (ticket.category === 'yandex360'
      ? 'yandex_360'
      : ticket.category === 'propresenter'
        ? 'propresenter'
        : undefined)
  const name = ticket.person?.fio || ticket.person?.username
  if (!admin) return <ProductLogo id={id} fallback={<Headphones size={22} />} />
  return <span className="ticket-person">
    <UserAvatar id={ticket.userId} name={name || 'Клиент'} scope={base(true) + '/' + ticket.id + '/avatars/' + ticket.userId} />
    <ProductLogo id={id} />
  </span>
}
function ClosedNotice({ ticket, admin }: { ticket: Conversation; admin: boolean }) {
  const label =
    ticket.closedBy === 'user'
      ? admin
        ? 'Клиент завершил диалог'
        : 'Вы завершили диалог'
      : ticket.closedBy === 'admin'
        ? 'Поддержка завершила диалог'
        : ticket.closedBy === 'system'
          ? 'Диалог завершён автоматически'
          : 'Диалог завершён'
  return (
    <div className="closed-notice" role="status">
      {label}
      {ticket.closedAt && <time dateTime={ticket.closedAt}>{date(ticket.closedAt)}</time>}
    </div>
  )
}
function TopicIcon({ id }: { id: string }) {
  if (id === 'propresenter' || id === 'yandex360')
    return <ProductLogo id={id === 'yandex360' ? 'yandex_360' : id} />
  const Icon =
    (
      {
        payment: CreditCard,
        subscription: KeyRound,
        team: UsersRound,
        hub: Settings2,
        other: MessageCircleMore,
      } as Record<string, typeof CreditCard>
    )[id] || MessageCircleMore
  return <Icon className="topic-icon" data-topic={id} size={18} aria-hidden />
}
function OpeningNotice({
  ticket,
  topics,
  empty,
  admin,
}: {
  ticket: Conversation
  topics?: Topics
  empty: boolean
  admin: boolean
}) {
  const products = useProducts()
  const category = topics?.categories[ticket.category || '']
  const issue = topics?.issues[ticket.category || '']?.[ticket.subcategory || '']
  const product = products.data?.find((p) => p.id === ticket.productId)?.name
  return (
    <div className="opening-notice" role="status">
      <div>
        <strong>Обращение создано</strong>
        <time dateTime={ticket.createdAt}>{date(ticket.createdAt)}</time>
      </div>
      {category && (
        <p>
          Тема <b>{clean(category)}</b>
        </p>
      )}
      {issue && (
        <p>
          Вопрос <b>{clean(issue)}</b>
        </p>
      )}
      {product && product !== clean(category || '') && (
        <p>
          Продукт <b>{product}</b>
        </p>
      )}
      {empty && !admin && <small>Ответ поддержки появится здесь. Можешь добавить сообщение или файл.</small>}
    </div>
  )
}
type FirstMessage = { text: string; file?: File }
async function prepareAttachment(file: File) {
  if (file.size < 1024 * 1024) return encodeFile(file)
  if (file.size > 8388608) throw Error('Максимальный размер файла 8 МБ')
  const upload = crypto.randomUUID()
  const step = 3 * 1024 * 1024
  await Promise.all(Array.from({ length: Math.ceil(file.size / step) }, (_, index) =>
    api('/api/support/uploads/' + upload + '/' + index, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: file.slice(index * step, (index + 1) * step),
    }),
  ))
  return { upload, name: file.name, size: file.size, mime: file.type }
}

const topicQuery = {
  queryKey: ['/api/support/topics'],
  queryFn: () => api<Topics>('/api/support/topics'),
  staleTime: 600000,
  refetchInterval: false as const,
  refetchOnWindowFocus: false,
}

function pasteImage(e: ClipboardEvent, attach: (file: File) => void, warn: (value: string) => void) {
  const file = Array.from(e.clipboardData.files).find((f) => f.type.startsWith('image/'))
  if (!file) return
  e.preventDefault()
  if (!file.size || file.size > 8388608) return warn('Выбери непустой файл до 8 МБ')
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return warn('Подойдут JPG, PNG или WebP')
  warn('')
  attach(file)
}

function NewTicket({ topics, go }: { topics: Topics; go: (id: string) => void }) {
  const [category, choose] = useState(''),
    [subcategory, setIssue] = useState(''),
    [product, setProduct] = useState('none')
  const [text, setText] = useState(''),
    [file, setFile] = useState<File>(),
    [warning, warn] = useState('')
  const toast = useToast(),
    client = useQueryClient(),
    products = useProducts()
  const options = Object.fromEntries(
    (products.data || []).filter((p) => p.id !== 'other').map((p) => [p.id, p.name]),
  )
  const showProducts = ['subscription', 'payment'].includes(category)
  const create = useMutation({
    mutationFn: async () => {
      const [ticket, attachment] = await Promise.all([post<Conversation>(base(false), {
        category,
        subcategory,
        product:
          showProducts && product !== 'none'
            ? product
            : category === 'propresenter'
              ? 'propresenter'
              : category === 'yandex360'
                ? 'yandex_360'
                : undefined,
      }), file ? prepareAttachment(file).catch(() => null) : undefined])
      const path = base(false) + '/' + ticket.id
      if (text.trim() || file) {
        try {
          if (attachment === null) throw Error()
          const sent = await post<SupportMessage>(path + '/messages', { text: text.trim(), file: attachment })
          client.setQueryData<Conversation>([path], { ...ticket, messages: [sent] })
        } catch {
          client.setQueryData<FirstMessage>(['support-draft', ticket.id], { text, file })
        }
      }
      return ticket
    },
    onSuccess: (ticket) => {
      go(ticket.id)
      if ((text.trim() || file) && !client.getQueryData(['support-draft', ticket.id]))
        toast('Обращение создано · Сообщение отправлено', 'accepted')
      void client.invalidateQueries({ queryKey: [base(false)] })
      void client.invalidateQueries({ queryKey: [base(false) + '/' + ticket.id] })
    },
  })
  const limit = file ? 1000 : 4000
  return (
    <form
      className="ticket-form"
      onPaste={(e) => { if (!create.isPending) pasteImage(e, setFile, warn) }}
      onSubmit={(e) => {
        e.preventDefault()
        if (subcategory && !create.isPending && !warning && text.length <= limit) create.mutate()
      }}
    >
      <h2>Новое обращение</h2>
      <fieldset disabled={create.isPending}>
        <div className="ticket-field">
          <div>
            Тема <span aria-hidden>*</span>
          </div>
          <Choice
            required
            label="Выбери тему"
            value={category}
            options={labels(topics.categories)}
            icon={(id) => <TopicIcon id={id} />}
            change={(c) => {
              choose(c)
              setIssue(c === 'other' ? 'other' : '')
              setProduct('none')
            }}
          />
        </div>
        {category && category !== 'other' && (
          <div className="ticket-field">
            <div>
              Вопрос <span aria-hidden>*</span>
            </div>
            <Choice
              required
              label="В чём вопрос?"
              value={subcategory}
              options={labels(topics.issues[category])}
              change={setIssue}
            />
          </div>
        )}
        {showProducts && (
          <div className="ticket-field">
            <div>Продукт</div>
            <Choice
              label="Продукт"
              value={product}
              options={{ none: 'Без привязки к продукту', ...options }}
              change={setProduct}
              icon={(id) => <ProductLogo id={id} />}
            />
          </div>
        )}
        <label className="ticket-field">
          <span>
            Сообщение <small>Необязательно</small>
          </span>
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={limit}
            placeholder="Расскажи, что случилось"
            rows={3}
          />
        </label>
        {file ? (
          <div className="preview" key={file.name + file.lastModified}>
            <Media
              path=""
              name={file.name}
              file={file}
              type={file.type === 'video/mp4' ? 'video' : 'image'}
            />
            <span className="grow truncate">{file.name}</span>
            <button type="button" aria-label="Убрать файл" onClick={() => setFile(undefined)}>
              <X size={17} />
            </button>
          </div>
        ) : (
          <label className="ticket-attach">
            <Paperclip size={17} /> Фото или видео <small>Ctrl + V · до 8 МБ</small>
            <input
              type="file"
              className="sr-only"
              aria-label="Фото или видео"
              accept="image/png,image/jpeg,image/webp,video/mp4"
              onChange={(e) => {
                const selected = e.target.files?.[0]
                e.target.value = ''
                if (!selected) return
                if (selected.size > 8388608 || !selected.size) warn('Выбери непустой файл до 8 МБ')
                else if (!['image/png', 'image/jpeg', 'image/webp', 'video/mp4'].includes(selected.type))
                  warn('Подойдут JPG, PNG, WebP или видео MP4')
                else {
                  warn('')
                  setFile(selected)
                }
              }}
            />
          </label>
        )}
        {warning && (
          <button type="button" className="file-warning" onClick={() => warn('')}>
            {warning}
            <X size={16} />
          </button>
        )}
        {text.length > limit && (
          <p role="alert">С вложением можно отправить до 1 000 символов. Сократи текст или убери файл.</p>
        )}
        {create.error && <p role="alert">{create.error.message}</p>}
        <button
          type="submit"
          disabled={!subcategory || create.isPending || !!warning || text.length > limit}
          className="accent-button start-chat"
        >
          <MessageCircle size={17} />
          {create.isPending ? 'Открываем…' : 'Открыть диалог'}
        </button>
      </fieldset>
    </form>
  )
}
export function Tickets({ admin = false }: { admin?: boolean }) {
  const tickets = useData<Conversation[]>(base(admin)),
    topics = useQuery(topicQuery),
    router = useRouter()
  const [q, set] = useState(''),
    [status, filter] = useState('all')
  if (tickets.isLoading) return <PageSkeleton />
  if (!tickets.data) return <ErrorState message={tickets.error?.message} retry={tickets.refetch} />
  const open = tickets.data.find((t) => t.status === 'open')
  const list = tickets.data.filter(
    (t) =>
      (status === 'all' || status === t.status) &&
      [t.userId, t.person?.fio, t.person?.username, topic(t, topics.data)]
        .join(' ')
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  )
  return (
    <div className={admin ? 'stack' : 'dashboard'}>
      <section className="card panel">
        <h2>
          <MessageCircle />
          Обращения
        </h2>
        {admin && (
          <div className="filters mt-5">
            <SearchBox label="Имя, Telegram или тема" value={q} change={set} />
            <Choice
              value={status}
              label="Статус"
              change={filter}
              options={{ all: 'Все обращения', open: 'Открытые', closed: 'Закрытые' }}
            />
          </div>
        )}
        {!list.length ? (
          <p className="muted mt-4">Обращений пока нет.</p>
        ) : (
          <div className="rows">
            {list.map((t) => (
              <Link className="row" key={t.id} href={route(admin) + '/' + t.id}>
                <TicketLogo ticket={t} admin={admin} />
                <div className="grow">
                  <strong>{admin ? t.person?.fio || 'ID ' + t.userId : topic(t, topics.data)}</strong>
                  <small>
                    {admin ? topic(t, topics.data) + ' · ' : ''}
                    {date(t.updatedAt)}
                  </small>
                </div>
                <span className={'badge ' + (t.status === 'open' ? 'active' : 'pending')}>
                  {t.status === 'open' ? 'Открыто' : 'Закрыто'}
                </span>
                <ChevronRight size={17} />
              </Link>
            ))}
          </div>
        )}
      </section>
      {!admin && (
        <div className="card panel stack">
          {open ? (
            <Link className="accent-button" href={'/support/' + open.id}>
              Продолжить диалог
            </Link>
          ) : topics.data ? (
            <NewTicket topics={topics.data} go={(id) => router.push('/support/' + id)} />
          ) : topics.error ? (
            <ErrorState retry={topics.refetch} />
          ) : (
            <div className="skeleton h-32" />
          )}
          <Link className="secondary-button" href="/guide">
            Инструкции
          </Link>
          <a className="textlink" href="https://t.me/vitaly_kolodchenko" target="_blank" rel="noreferrer">
            Написать разработчику
          </a>
        </div>
      )}
    </div>
  )
}
function Media({ path, type, name, file }: { path: string; type: string; name: string; file?: File }) {
  const [src, set] = useState('')
  const placeholder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    async function load() {
      const blob =
        file ||
        (await fetch(path, { signal: controller.signal, headers: { authorization: authHeader() } }).then(
          (r) => {
            if (!r.ok) throw Error()
            return r.blob()
          },
        ))
      if (controller.signal.aborted || !blob) return
      url = URL.createObjectURL(blob)
      set(url)
    }
    const start = () => void load().catch(() => {
      if (!controller.signal.aborted) set('error')
    })
    let observer: IntersectionObserver | undefined
    if (file) start()
    else if (type !== 'document' && placeholder.current) {
      observer = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting) return
        observer?.disconnect()
        start()
      }, { rootMargin: '200px' })
      observer.observe(placeholder.current)
    }
    return () => {
      observer?.disconnect()
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [path, type, file])
  if (file && type === 'document') return <span>{name}</span>
  if (type === 'document' || src === 'error') return <FileButton path={path} label={name} />
  if (!src) return <div ref={placeholder} className="skeleton h-10 w-36" />
  if (type === 'image')
    return (
      <a href={src} target="_blank" rel="noreferrer">
        <Image unoptimized width={340} height={260} src={src} alt={name} />
      </a>
    )
  return type === 'video' ? <video controls playsInline src={src} /> : <audio controls src={src} />
}
function excerpt(m: SupportMessage) {
  return (
    m.text?.slice(0, 120) ||
    m.attachments[0]?.fileName ||
    { voice: 'Голосовое сообщение', video: 'Видео', image: 'Фото' }[m.attachments[0]?.type] ||
    'Вложение'
  )
}
const chatDay = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })
const chatTime = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' })

function grouped(a: SupportMessage, b?: SupportMessage) {
  if (!b || a.senderType === 'system' || a.senderType !== b.senderType || a.senderId !== b.senderId)
    return false
  const first = new Date(a.createdAt)
  const second = new Date(b.createdAt)
  return Math.abs(+first - +second) <= 300000 && first.toDateString() === second.toDateString()
}

function MessageText({ text }: { text: string }) {
  // Only public web links. Keep line breaks and trailing punctuation outside the link.
  const parts = text.split(/(\b(?:https?:\/\/|www\.|t\.me\/)[^\s<>"«»]+)/giu)
  return parts.map((part, index) => {
    if (index % 2 === 0) return part
    let label = part.replace(/[.,!?;:…]+$/u, '')
    if (label.endsWith(')') && !label.includes('(')) label = label.slice(0, -1)
    const href = /^https?:/i.test(label) ? label : 'https://' + label
    if (!URL.canParse(href)) return part
    return (
      <Fragment key={index}>
        <a href={href} target="_blank" rel="noopener noreferrer">
          {label}
        </a>
        {part.slice(label.length)}
      </Fragment>
    )
  })
}

function useReplySwipe() {
  const start = useRef<{ id: number; x: number; y: number } | null>(null)

  function reset(el: HTMLElement) {
    start.current = null
    el.style.removeProperty('--swipe')
    delete el.dataset.dragging
  }

  return {
    onPointerDown(e: PointerEvent<HTMLDivElement>) {
      if (e.pointerType === 'mouse' || !e.isPrimary || (e.target as Element).closest('button, video, audio'))
        return
      start.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
    },
    onPointerMove(e: PointerEvent<HTMLDivElement>) {
      const from = start.current
      if (!from || from.id !== e.pointerId) return
      const el = e.currentTarget
      const dx = from.x - e.clientX
      const dy = Math.abs(e.clientY - from.y)
      if (!el.dataset.dragging) {
        if (Math.max(Math.abs(dx), dy) < 9) return
        if (dx < dy * 1.5 || dx <= 0) return reset(el)
        el.setPointerCapture(e.pointerId)
      }
      el.dataset.dragging = dx >= 52 ? 'ready' : 'moving'
      el.style.setProperty('--swipe', -Math.min(68, Math.max(0, dx)) + 'px')
    },
    onPointerCancel(e: PointerEvent<HTMLDivElement>) {
      if (start.current?.id === e.pointerId) reset(e.currentTarget)
    },
    onPointerUp(e: PointerEvent<HTMLDivElement>) {
      if (start.current?.id !== e.pointerId) return
      const el = e.currentTarget
      const ready = el.dataset.dragging === 'ready'
      reset(el)
      if (ready) el.querySelector<HTMLButtonElement>('.reply')?.click()
    },
  }
}

function ConversationView({ id, admin = false, onNew }: { id: string; admin?: boolean; onNew?: () => void }) {
  const client = useQueryClient()
  const [draft] = useState(() =>
    admin ? undefined : client.getQueryData<FirstMessage>(['support-draft', id]),
  )
  const [hasText, setHasText] = useState(!!draft?.text.trim())
  const path = base(admin) + '/' + id
  const { me } = useHub(),
    query = useData<Conversation>(path, 5000),
    change = useAction(),
    topics = useQuery(topicQuery)
  const form = useRef<HTMLFormElement>(null),
    list = useRef<HTMLDivElement>(null),
    stick = useRef(true)
  const [file, setFile] = useState<File | undefined>(draft?.file),
    [warning, warn] = useState(
      draft ? 'Обращение создано. Проверь переписку и повтори отправку, если сообщения нет.' : '',
    ),
    [locked, lock] = useState(false)
  const swipe = useReplySwipe()
  const [answer, reply] = useState<SupportMessage>()
  const send = useMutation({
    mutationFn: async (text: string) =>
      post<SupportMessage>(path + '/messages', {
        text,
        replyTo: answer?.id,
        file: file ? await prepareAttachment(file) : undefined,
      }),
    onSuccess: (sent) => {
      const input = form.current?.querySelector('textarea')
      if (input) input.value = ''
      if (draft) client.removeQueries({ queryKey: ['support-draft', id] })
      warn('')
      setHasText(false)
      setFile(undefined)
      reply(undefined)
      stick.current = true
      client.setQueryData<Conversation>([path], (current) => {
        if (!current || current.messages?.some((m) => m.id === sent.id)) return current
        return { ...current, messages: [...(current.messages || []), sent] }
      })
    },
  })
  const messages = query.data?.messages || []
  const own = admin ? 'admin' : 'user'
  const byId = new Map(messages.map((m) => [m.id, m]))
  useEffect(() => {
    const box = list.current
    if (!box || !query.data?.messages?.length) return
    const visible = new Set<string>()
    let timer: number
    const mark = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(async () => {
        if (document.visibilityState !== 'visible' || box.closest('[aria-hidden="true"]') || !visible.size)
          return
        const ids = [...visible].slice(0, 100)
        try {
          await post(path + '/read', { ids })
          void client.invalidateQueries({ queryKey: [path] })
          void client.invalidateQueries({ queryKey: ['/api/inbox'] })
        } catch {
          /* Retry when the conversation refreshes. */
        }
      }, 450)
    }
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = entry.target.getAttribute('data-incoming')!
          if (
            entry.isIntersecting &&
            (entry.intersectionRatio >= 0.25 || entry.intersectionRect.height >= 100)
          )
            visible.add(id)
          else visible.delete(id)
        }
        mark()
      },
      { threshold: [0, 0.01, 0.05, 0.1, 0.2, 0.25] },
    )
    box.querySelectorAll('[data-incoming]').forEach((el) => observer.observe(el))
    document.addEventListener('visibilitychange', mark)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', mark)
    }
  }, [query.data?.messages, query.dataUpdatedAt, path, client])
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    // Loaded media changes scrollHeight before the previous scroll event fires.
    // Only a move toward older messages should turn off following the bottom.
    let previous = el.scrollTop
    const onScroll = () => {
      if (el.scrollHeight - el.scrollTop - el.clientHeight < 40) stick.current = true
      else if (el.scrollTop < previous - 1) stick.current = false
      previous = el.scrollTop
    }
    const down = () => {
      if (!stick.current) return
      el.scrollTop = el.scrollHeight
      previous = el.scrollTop
    }
    down()
    const observer = new ResizeObserver(down)
    observer.observe(el)
    if (el.lastElementChild) observer.observe(el.lastElementChild)
    el.addEventListener('scroll', onScroll)
    return () => {
      el.removeEventListener('scroll', onScroll)
      observer.disconnect()
    }
  }, [messages.length, query.isLoading, query.data?.status])
  if (query.isLoading) return <div className="skeleton h-60" />
  if (!query.data) return <ErrorState retry={query.refetch} message={query.error?.message} />
  const t = query.data,
    open = t.status === 'open',
    canReply = !admin || me.permissions.includes('support.reply')
  const author = (m: SupportMessage) =>
    m.senderType === own ? 'Вы' : m.senderType === 'admin' ? 'Поддержка ХАБ' : t.person?.fio || 'Клиент'
  const action = () => change.mutate({ path: path + (open ? '/close' : '/reopen') })
  return (
    <div className={admin ? 'support-layout' : ''}>
      <section className="card messenger">
        <div className="between chat-top">
          <TicketLogo ticket={t} admin={admin} />
          <div className="grow">
            <strong>{topic(t, topics.data)}</strong>
            <small className={open ? 'chat-online' : ''}>
              {open ? 'Диалог открыт' : 'Обращение закрыто'}
            </small>
          </div>
          {canReply &&
            (open ? (
              <Confirm title="Завершить обращение?" run={action}>
                <button className="end-chat" disabled={change.isPending}>
                  Завершить
                </button>
              </Confirm>
            ) : admin ? (
              <button className="textlink" onClick={action} disabled={change.isPending}>
                Возобновить
              </button>
            ) : null)}
        </div>
        <div ref={list} className="chat" role="log" aria-label="Переписка">
          <div className="message-list">
            <OpeningNotice ticket={t} topics={topics.data} empty={!messages.length && open} admin={admin} />
            {messages.map((m, index) => {
              const parent = m.replyTo ? byId.get(m.replyTo) : undefined,
                mine = m.senderType === own
              const previous = messages[index - 1]
              const date = new Date(m.createdAt)
              const day = chatDay.format(date)
              const joined = grouped(m, previous)
              const last = !grouped(m, messages[index + 1])
              const system = m.senderType === 'system'
              return (
                <Fragment key={m.id}>
                  {(!previous || chatDay.format(new Date(previous.createdAt)) !== day) && (
                    <time className="chat-day" dateTime={m.createdAt}>
                      {day}
                    </time>
                  )}
                  <div
                    tabIndex={-1}
                    id={'msg-' + m.id}
                    className={system ? 'chat-event' : mine ? 'bubble mine' : 'bubble'}
                    {...(!system && open && canReply ? swipe : {})}
                    data-joined={joined || undefined}
                    data-last={last || undefined}
                    data-incoming={!mine && !m.readAt && m.senderType !== 'system' ? m.id : undefined}
                  >
                    {!system && open && canReply && (
                      <span className="swipe-arrow" aria-hidden="true">
                        <Reply size={18} />
                      </span>
                    )}
                    {!system && !joined && <strong className="chat-author">
                      <UserAvatar id={m.senderId || (mine ? me.telegramId : undefined)}
                        name={author(m)} size="small" scope={path + '/avatars/' + m.senderId} />
                      {author(m)}
                    </strong>}
                    {parent && (
                      <button
                        type="button"
                        className="quoted"
                        onClick={() => {
                          const target = document.getElementById('msg-' + parent.id)
                          target?.scrollIntoView({ block: 'center', behavior: 'instant' })
                          target?.focus({ preventScroll: true })
                        }}
                      >
                        <strong>{author(parent)}</strong>
                        {excerpt(parent)}
                      </button>
                    )}
                    {m.attachments.map((a, i) => (
                      <div className="bubble-media" key={i}>
                        <Media
                          path={path + '/files/' + m.id + '/' + i}
                          type={a.type}
                          name={a.fileName || 'Вложение'}
                        />
                      </div>
                    ))}
                    {m.text && (
                      <p className="bubble-text">
                        <MessageText text={m.text} />
                      </p>
                    )}
                    <small>
                      <time dateTime={m.createdAt} title={day}>
                        {chatTime.format(date)}
                      </time>
                      {mine && (
                        <span
                          role="img"
                          aria-label={m.readAt ? 'Прочитано' : 'Отправлено'}
                          title={m.readAt ? 'Прочитано в ХАБ' : 'Отправлено'}
                        >
                          {m.readAt ? <CheckCheck size={16} /> : <Check size={15} />}
                        </span>
                      )}
                      {!system && open && canReply && (
                        <button
                          className="reply"
                          aria-label={'Ответить на «' + excerpt(m) + '»'}
                          disabled={send.isPending}
                          title="Ответить"
                          onClick={() => {
                            reply(m)
                            form.current?.querySelector('textarea')?.focus()
                          }}
                        >
                          <Reply size={16} />
                        </button>
                      )}
                    </small>
                  </div>
                </Fragment>
              )
            })}
            {send.isPending && (
              <div className="bubble mine" role="status">
                {send.variables || file?.name}
                <small>Отправляем…</small>
              </div>
            )}
            {!open && <ClosedNotice ticket={t} admin={admin} />}
          </div>
        </div>
        {!open && onNew && (
          <button className="new-chat" onClick={onNew}>
            Новое обращение
          </button>
        )}
        {open && canReply && (
          <form
            className="composer"
            onPaste={(e) => { if (!locked && !send.isPending) pasteImage(e, setFile, warn) }}
            ref={form}
            onSubmit={(e) => {
              e.preventDefault()
              if (locked || send.isPending || (!hasText && !file)) return
              stick.current = true
              send.mutate(String(new FormData(e.currentTarget).get('text') || ''))
            }}
          >
            {file && (
              <div className="preview" key={file.name + file.lastModified}>
                <Media
                  file={file}
                  path=""
                  name={file.name}
                  type={
                    file.type.startsWith('image/')
                      ? 'image'
                      : file.type.startsWith('audio/')
                        ? 'voice'
                        : file.type.startsWith('video/')
                          ? 'video'
                          : 'document'
                  }
                />
                <button
                  type="button"
                  aria-label="Убрать файл"
                  disabled={send.isPending}
                  onClick={() => setFile(undefined)}
                >
                  <X />
                </button>
              </div>
            )}
            {answer && (
              <div className="replying" role="status">
                <Reply size={18} aria-hidden="true" />
                <div className="quoted">
                  <strong>{author(answer)}</strong>
                  {excerpt(answer)}
                </div>
                <button type="button" aria-label="Отменить ответ" onClick={() => reply(undefined)}>
                  <X size={17} />
                </button>
              </div>
            )}
            <div className="writing">
              <div className="draft-input" hidden={locked}>
                <label title="Файл до 8 МБ" aria-label="Прикрепить файл">
                  <Paperclip size={20} />
                  <input
                    className="sr-only"
                    type="file"
                    aria-label="Прикрепить файл"
                    disabled={send.isPending}
                    onChange={(e) => {
                      const f = e.target.files?.[0]
                      warn('')
                      if (f && f.size > 8388608) warn('Максимальный размер файла 8 МБ')
                      else setFile(f)
                      e.target.value = ''
                    }}
                  />
                </label>
                <Textarea
                  name="text"
                  defaultValue={draft?.text}
                  aria-label="Сообщение"
                  maxLength={file ? 1000 : 4000}
                  placeholder="Сообщение"
                  onChange={(e) => setHasText(!!e.target.value.trim())}
                  required={!file}
                  rows={1}
                  disabled={send.isPending}
                  onKeyDown={(e) => {
                    if (
                      e.key === 'Enter' &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing &&
                      !window.matchMedia('(pointer: coarse)').matches
                    ) {
                      e.preventDefault()
                      form.current?.requestSubmit()
                    }
                  }}
                />
              </div>
              {!file && !send.isPending && <Voice attach={setFile} fail={warn} lock={lock} />}
              {!locked && (
                <button
                  className="submit"
                  aria-label="Отправить"
                  disabled={send.isPending || (!hasText && !file)}
                >
                  <Send size={18} />
                </button>
              )}
            </div>
            {(warning || send.error) && <p role="alert">{warning || send.error?.message}</p>}
          </form>
        )}
      </section>
      {admin && (
        <aside className="card panel stack">
          <h2>Клиент</h2>
          <Contact person={t.person} teams={t.teams} />
          {(!t.person || !me.permissions.includes('users.view')) && <CopyId value={String(t.userId)} />}
        </aside>
      )}
    </div>
  )
}
export function Chat({ id, admin = false }: { id: string; admin?: boolean }) {
  return (
    <main className="page">
      <Heading tools={false} title={admin ? 'Обращение' : 'Поддержка'} />
      <ConversationView id={id} admin={admin} key={id} />
    </main>
  )
}
function QuickChat({ close }: { close: () => void }) {
  const conversations = useData<Conversation[]>(base(false)),
    topics = useQuery(topicQuery)

  if (conversations.error || topics.error)
    return (
      <ErrorState
        retry={() => {
          void conversations.refetch()
          void topics.refetch()
        }}
      />
    )
  if (!topics.data || !conversations.data) return <div className="skeleton h-36" />
  return (
    <QuickThread
      close={close}
      topics={topics.data}
      active={conversations.data.find((t) => t.status === 'open')?.id}
    />
  )
}
// Keep the current thread visible when closing it removes it from the open list.
function QuickThread({ close, topics, active }: { close: () => void; topics: Topics; active?: string }) {
  const [id, go] = useState(active)
  const current = id || active
  return (
    <>
      <Link className="textlink" href={'/support' + (current ? '/' + current : '')} onClick={close}>
        <Maximize2 size={15} />
        Открыть на странице
      </Link>
      {current ? (
        <ConversationView key={current} id={current} onNew={() => go(undefined)} />
      ) : (
        <NewTicket topics={topics} go={go} />
      )}
    </>
  )
}
export function ChatButton() {
  const [open, set] = useState(false)
  const client = useQueryClient()
  function preload() {
    void client.prefetchQuery(topicQuery)
    void client.prefetchQuery({
      queryKey: [base(false)], queryFn: () => api<Conversation[]>(base(false)), staleTime: 3000,
    })
  }
  return (
    <Dialog open={open} onOpenChange={set}>
      <DialogTrigger onPointerEnter={preload} onFocus={preload} className="chat-launch" aria-label="Чат поддержки">
        <Headphones size={23} />
        <SupportCount />
      </DialogTrigger>
      <DialogContent className="quick-chat" aria-describedby={undefined}>
        <DialogTitle>Поддержка ХАБ</DialogTitle>
        <QuickChat close={() => set(false)} />
      </DialogContent>
    </Dialog>
  )
}
