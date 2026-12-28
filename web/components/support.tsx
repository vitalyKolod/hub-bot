'use client'
import { usePagedList } from './paged-list'
import { api } from '@/lib/api'
import { type ClipboardEvent, type PointerEvent, Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { supportNavigation } from '@/lib/support-navigation'
import Link from 'next/link'
import { AttachmentDialog, MessageMedia } from './chat-media'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Clock, Smile, ArrowLeft, Tags, Tag, CircleCheck, MessagesSquare,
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
} from 'lucide-react'
import { UserAvatar } from './user-avatar'
import { useHub, useAction, post, date, useProducts } from '@/lib/data'
import type { Conversation, SupportMessage } from '@/lib/types'
import { Heading } from './dashboard'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { encodeFile } from './flow'
import { Choice, Confirm, SearchBox } from './controls'
import { Textarea } from './ui/textarea'
import { ProductLogo } from './subscription-card'
import { useToast } from './toast'
import { Voice } from './voice'
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover'
import { useSupportSeen } from './inbox'
import { SupportClient } from './support-client'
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
        all: Tags,
        uncategorized: Tag,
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

const consultationText = 'Хочу записаться на консультацию по организации медиаслужения в нашей церкви.'
function NewTicket({ topics, go, consultation }: { consultation: boolean; topics: Topics; go: (id: string) => void }) {
  const [category, choose] = useState(consultation ? 'other' : ''),
    [subcategory, setIssue] = useState(consultation ? 'other' : ''),
    [product, setProduct] = useState('none')
  const [text, setText] = useState(consultation ? consultationText : ''),
    [file, setFile] = useState<File>(),
    [pendingFile, preview] = useState<File>(),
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
      void client.invalidateQueries({ queryKey: ['/api/inbox'] })
      void client.invalidateQueries({ queryKey: [base(false)] })
      void client.invalidateQueries({ queryKey: [base(false) + '/' + ticket.id] })
    },
  })
  const limit = file ? 1000 : 4000
  return (
    <form
      className="ticket-form"
      onPaste={(e) => { if (!create.isPending && !pendingFile) pasteImage(e, preview, warn) }}
      onSubmit={(e) => {
        e.preventDefault()
        if (subcategory && !create.isPending && !warning && text.length <= limit) create.mutate()
      }}
    >
      {pendingFile && <AttachmentDialog file={pendingFile} initial={text} busy={false} staging
        cancel={() => preview(undefined)} confirm={value => {
          setText(value)
          setFile(pendingFile)
          preview(undefined)
        }} />}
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
            <button type="button" className="staged-file" onClick={() => preview(file)}>
              <Paperclip size={17} /><span className="truncate">{file.name}</span>
            </button>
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
                  preview(selected)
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
export function Tickets({ admin = false, consultation = false }: { admin?: boolean; consultation?: boolean }) {
  const topics = useQuery(topicQuery), router = useRouter()
  const [q, set] = useState(''),
    [category, chooseCategory] = useState('all'),
    [status, filter] = useState('all')
  const { query: tickets, top, pagination } = usePagedList<Conversation>(base(admin), { q, category, status })
  useSupportSeen(tickets.isSuccess)
  const open = tickets.data?.openId
  const end = useAction()
  const list = tickets.data?.items || []
  return (
    <div className={admin ? 'stack' : 'grid2 ticket-home'}>
      {!admin && (
        <div className="card panel stack">
          {!tickets.data ? <div className="skeleton h-32" /> : open ? (
            <>
              <Link className="accent-button" href={'/support/' + open + (consultation ? '?consultation=1' : '')}>
                Продолжить диалог
              </Link>
              <Confirm title="Завершить текущий диалог?" description="Переписка останется в истории. Откроется форма нового обращения."
                run={() => end.mutate({ path: base(false) + '/' + open + '/close' })}>
                <button className="secondary-button" disabled={end.isPending}>Новое обращение</button>
              </Confirm>
            </>
          ) : topics.data ? (
            <NewTicket key={String(consultation)} consultation={consultation} topics={topics.data} go={(id) => router.push('/support/' + id)} />
          ) : topics.error ? (
            <ErrorState retry={topics.refetch} />
          ) : (
            <div className="skeleton h-32" />
          )}
          <a className="textlink" href="https://t.me/vitaly_kolodchenko" target="_blank" rel="noreferrer">
            Написать разработчику
          </a>
        </div>
      )}
      <section className="card panel">
        <h2>
          <MessageCircle />
          Обращения
        </h2>
        <div ref={top} className="scroll-mt-20">
          <div className="filters ticket-filters mt-5">
            <SearchBox label={admin ? 'Имя, Telegram или тема' : 'Поиск по теме'} value={q} change={set} />
            <Choice label="Тема" value={category} change={chooseCategory}
              icon={admin ? id => <TopicIcon id={id} /> : undefined}
              options={{ all: 'Все темы', ...labels(topics.data?.categories || {}), uncategorized: 'Без темы' }} />
            <Choice
              value={status}
              label="Статус"
              icon={admin ? id => {
                const Icon = id === 'open' ? MessageCircle : id === 'closed' ? CircleCheck : MessagesSquare
                return <Icon size={17} aria-hidden />
              } : undefined}
              change={filter}
              options={{ all: 'Все обращения', open: 'Открытые', closed: 'Закрытые' }}
            />
          </div>
        </div>
        {pagination}
        {tickets.error ? <ErrorState message={tickets.error.message} retry={tickets.refetch} /> :
          !tickets.data ? <PageSkeleton rows /> : !list.length ? (
          q || category !== 'all' || status !== 'all'
            ? <EmptyState inline art="search" title="По этим фильтрам обращений нет"/>
            : <EmptyState inline art="forum" title="Обращений пока нет"/>
        ) : (
          <div className="rows ticket-list">
            {list.map((t) => (
              <Link className="row" key={t.id} href={route(admin) + '/' + t.id}>
                <TicketLogo ticket={t} admin={admin} />
                <div className="grow ticket-summary">
                  <div>
                    <strong>{admin ? t.person?.fio || 'ID ' + t.userId : topic(t, topics.data)}</strong>
                    {admin && <small>{topic(t, topics.data)}</small>}
                  </div>
                  <div className="ticket-meta">
                    <span className={'badge ' + (t.status === 'open' ? 'active' : 'pending')}>
                      {t.status === 'open' ? 'Открыто' : 'Закрыто'}
                    </span>
                    <small>{date(t.updatedAt)}</small>
                  </div>
                </div>
                {!!t.unread && <span className="payment-count" aria-label={'Непрочитанных сообщений: ' + t.unread}>{t.unread}</span>}
                <ChevronRight size={17} />
              </Link>
            ))}
          </div>
        )}
      {pagination}
      </section>
    </div>
  )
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

const reactions = ['👍', '❤️', '😂', '🙏', '🔥', '😢']
const stickers = ['🙌', '🤝', '🫶', '🥳', '👌', '🤗']
type ChatWindow = Conversation & { cursor?: number; hasOlder?: boolean; partial?: boolean }

function mergeMessages(current: SupportMessage[] = [], changes: SupportMessage[] = []) {
  if (!changes.length) return current
  const byId = new Map(current.map(m => [m.id, m]))
  for (const message of changes) byId.set(message.id, message)
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
}

function useChatWindow(path: string) {
  const client = useQueryClient()
  return useQuery<ChatWindow>({
    queryKey: [path],
    queryFn: async ({ signal }) => {
      const cursor = client.getQueryData<ChatWindow>([path])?.cursor
      const next = await api<ChatWindow>(path + '?window=1' + (cursor ? '&since=' + cursor : ''), { signal })
      const current = client.getQueryData<ChatWindow>([path])
      if (!current || !next.partial) return next
      return { ...current, ...next, hasOlder: current.hasOlder,
        messages: mergeMessages(current.messages, next.messages) }
    },
    refetchInterval: query => query.state.data?.status === 'closed' ? 10000 : 1000,
    retry: 1,
  })
}

function ConversationView({ id, admin = false }: { id: string; admin?: boolean }) {
  const client = useQueryClient()
  const [draft] = useState(() =>
    admin ? undefined : client.getQueryData<FirstMessage>(['support-draft', id]),
  )
  const consultation = useSearchParams().get('consultation') === '1' && !admin
  const initialText = draft?.text ?? (consultation ? consultationText : '')
  const [hasText, setHasText] = useState(!!initialText.trim())
  const path = base(admin) + '/' + id
  const { me } = useHub(),
    query = useChatWindow(path),
    change = useAction(),
    topics = useQuery(topicQuery)
  const form = useRef<HTMLFormElement>(null),
    list = useRef<HTMLDivElement>(null),
    stick = useRef(true)
  const restore = useRef<number | null>(null)
  const older = useMutation({
    mutationFn: (before: string) => api<ChatWindow>(path + '?window=1&before=' + before),
    onSuccess: page => {
      const box = list.current
      if (box) {
        stick.current = false
        restore.current = box.scrollHeight - box.scrollTop
      }
      client.setQueryData<ChatWindow>([path], current => current && ({
        ...current, hasOlder: page.hasOlder, messages: mergeMessages(current.messages, page.messages),
      }))
    },
  })
  const [attachment, setAttachment] = useState(draft?.file ? { file: draft.file, caption: draft.text } : undefined),
    file = attachment?.file,
    [warning, warn] = useState(
      draft ? 'Обращение создано. Проверь переписку и повтори отправку, если сообщения нет.' : '',
    ),
    [locked, lock] = useState(false)
  const swipe = useReplySwipe()
  const [panel, showPanel] = useState('')
  const lastTyped = useRef<ReturnType<typeof setTimeout> | null>(null)
  function signalTyping(typing: boolean) {
    if (typing && lastTyped.current) return

    if (lastTyped.current) clearTimeout(lastTyped.current)
    lastTyped.current = typing ? setTimeout(() => { lastTyped.current = null }, 2000) : null
    void post(path + '/typing', { typing }).catch(() => {})
  }
  const react = useMutation({
    mutationFn: (body: { id: string; emoji: string }) => post(path + '/reaction', body),
    onSuccess: (_, { id, emoji }) => {
      showPanel('')
      client.setQueryData<ChatWindow>([path], current => current && ({
        ...current, messages: current.messages?.map(m => m.id !== id ? m :
          { ...m, reactions: { ...m.reactions, [admin ? 'admin' : 'user']: emoji } }),
      }))
    },
    onError: () => warn('Не удалось сохранить реакцию'),
  })
  const [answer, reply] = useState<SupportMessage>()
  const send = useMutation({
    mutationFn: async (text: string) =>
      post<SupportMessage>(path + '/messages', {
        text,
        replyTo: answer?.id,
        file: file ? await prepareAttachment(file) : undefined,
      }),
    onSuccess: (sent) => {
      signalTyping(false)
      showPanel('')
      if (draft) client.removeQueries({ queryKey: ['support-draft', id] })
      warn('')
      const input = form.current?.querySelector('textarea')
      if (input) input.value = ''
      setHasText(false)
      setAttachment(undefined)
      reply(undefined)
      stick.current = true
      client.setQueryData<Conversation>([path], (current) => {
        if (!current || current.messages?.some((m) => m.id === sent.id)) return current
        return { ...current, messages: [...(current.messages || []), sent] }
      })
    },
  })
  function attach(file: File) {
    send.reset()
    warn('')
    setAttachment({ file, caption: form.current?.querySelector('textarea')?.value || '' })
  }
  const messages = query.data?.messages || []
  const own = admin ? 'admin' : 'user'
  const lastSeen = useRef<string | null>(null)
  useLayoutEffect(() => {
    const rows = query.data?.messages
    if (!rows) return
    const previous = lastSeen.current
    lastSeen.current = rows.at(-1)?.id ?? ''
    if (previous === null || previous === lastSeen.current || !stick.current || document.documentElement.dataset.motion === 'off' ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = previous ? rows.findIndex(row => row.id === previous) + 1 : 0
    if (previous && !start) return
    for (const row of rows.slice(Math.max(start, rows.length - 4))) {
      if (row.senderType === 'system') continue
      document.getElementById('msg-' + row.id)?.animate([
        { opacity: .25, translate: '0 10px' }, { opacity: 1, translate: '0 0' },
      ], { duration: 250, easing: 'cubic-bezier(.22,.72,.18,1)' })
    }
  }, [query.data?.messages])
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
          void client.invalidateQueries({ queryKey: [base(admin)] })
          void client.invalidateQueries({ queryKey: [admin ? '/api/admin/inbox' : '/api/inbox'] })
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
  }, [query.data?.messages, path, client, admin])
  useLayoutEffect(() => {
    const el = list.current
    if (!el) return
    // Loaded media changes scrollHeight before the previous scroll event fires.
    // Only a move toward older messages should turn off following the bottom.
    if (restore.current !== null) {
      el.scrollTop = el.scrollHeight - restore.current
      restore.current = null
    }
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
    canReply = !admin || me.permissions.includes('support.reply'),
    canManage = !admin || me.permissions.includes('support.manage') || (open && me.permissions.includes('support.close'))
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
              {!open ? 'Обращение закрыто' : !t.typing ? 'Диалог открыт' : admin ? 'Клиент печатает…' : 'Поддержка печатает…'}
            </small>
          </div>
          {!canManage ? null : open ? (
            <Confirm title="Завершить обращение?" run={action}>
              <button className="end-chat" disabled={!canReply || change.isPending}>
                Завершить
              </button>
            </Confirm>
          ) : admin ? (
            <button className="textlink" onClick={action} disabled={!canReply || change.isPending}>
              Возобновить
            </button>
          ) : null}
        </div>
        <div ref={list} className="chat" role="log" aria-label="Переписка">
          <div className="message-list">
            {query.data.hasOlder && messages[0] ?
              <button type="button" className="textlink self-center" disabled={older.isPending}
                onClick={() => older.mutate(messages[0].id)}>
                {older.isPending ? 'Загрузка…' : older.isError ? 'Повторить загрузку' : 'Загрузить предыдущие сообщения'}
              </button> :
              <OpeningNotice ticket={t} topics={topics.data} empty={!messages.length && open} admin={admin} />}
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
                    onContextMenu={event => {
                      if (system || !open || !canReply || window.getSelection()?.toString() ||
                        !(event.target instanceof Element) || !event.currentTarget.contains(event.target) ||
                        event.target.closest('a,video,audio,input,.bubble-media')) return
                      event.preventDefault()
                      showPanel(m.id)
                    }}
                    onClick={event => {
                      if (system || !open || !canReply || window.getSelection()?.toString() ||
                        !(event.target instanceof Element) || !event.currentTarget.contains(event.target) ||
                        event.target.closest('button,a,.bubble-media,[data-slot=popover-content]')) return
                      showPanel(panel === m.id ? '' : m.id)
                    }}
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
                        <MessageMedia
                          caption={m.text}
                          mime={a.mimeType || ''}
                          path={path + '/files/' + m.id + '/' + i}
                          type={a.type}
                          name={a.fileName || (a.type === 'image' ? 'Фото.jpg' : a.type === 'voice' ? 'Голосовое' : 'Вложение')}
                        />
                      </div>
                    ))}
                    {m.text && (
                      <p className="bubble-text" data-sticker={stickers.includes(m.text) || undefined}>
                        <MessageText text={m.text} />
                      </p>
                    )}
                    <div className="bubble-footer">
                    {m.reactions && (m.reactions.user || m.reactions.admin) &&
                      <span className="chat-reactions" key={m.reactions.user + '/' + m.reactions.admin}>
                        {m.reactions.user === m.reactions.admin ? <>{m.reactions.user} <b>2</b></> :
                          <>{m.reactions.user}{m.reactions.admin}</>}
                      </span>}
                    <small>
                      {!system && open && canReply &&
                        <Popover open={panel === m.id} onOpenChange={shown => showPanel(current => shown ? m.id : current === m.id ? '' : current)}>
                          <PopoverTrigger asChild>
                            <button type="button" className="reply" aria-label="Реакция"><Smile size={17}/></button>
                          </PopoverTrigger>
                          <PopoverContent side="bottom" sideOffset={6} align={mine ? 'end' : 'start'} collisionPadding={10}
                            className="chat-picks reaction-picker" aria-label="Выбери реакцию">
                            {reactions.map(emoji => <button key={emoji} aria-pressed={m.reactions?.[own] === emoji}
                              disabled={react.isPending} onClick={() => react.mutate({ id: m.id,
                                emoji: m.reactions?.[own] === emoji ? '' : emoji })}>{emoji}</button>)}
                          </PopoverContent>
                        </Popover>}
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
                  </div>
                </Fragment>
              )
            })}
            {send.isPending && (
              <div className="bubble mine" role="status">
                {send.variables || file?.name}
                <small><Clock size={14} aria-label="Отправляется" /></small>
              </div>
            )}
            {!open && <ClosedNotice ticket={t} admin={admin} />}
          </div>
        </div>
        {!open && !admin && <div className="chat-resume">
          <button type="button" className="accent-button" onClick={action} disabled={change.isPending}>Продолжить диалог</button>
          <Link className="new-chat" href="/support">Новое обращение</Link>
        </div>}
        {open && canReply && attachment && <AttachmentDialog file={attachment.file} initial={attachment.caption}
          busy={send.isPending} error={send.error?.message || warning}
          cancel={() => {
            setAttachment(undefined)
            send.reset()
            warn('')
            form.current?.querySelector('textarea')?.focus()
          }}
          confirm={caption => {
            stick.current = true
            send.mutate(caption)
          }} />}
        {open && !canReply && <button className="secondary-button" disabled>Только просмотр</button>}
        {open && canReply && (
          <form
            className="composer"
            onPaste={(e) => { if (!locked && !send.isPending) pasteImage(e, attach, warn) }}
            ref={form}
            onSubmit={(e) => {
              e.preventDefault()
              if (locked || send.isPending || file || !hasText) return
              stick.current = true
              send.mutate(String(new FormData(e.currentTarget).get('text') || ''))
            }}
          >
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
            {panel === 'emoji' && !locked && !send.isPending && <div className="chat-picks">
              {[...reactions, '😊', '👋', '✅', '🙂'].map(icon =>
                <button key={icon} type="button" onClick={() => {
                  const input = form.current?.querySelector('textarea')
                  if (!input || input.value.length + icon.length > input.maxLength) return
                  input.setRangeText(icon, input.selectionStart, input.selectionEnd, 'end')
                  input.focus()
                  setHasText(true)
                  signalTyping(true)
                }}>{icon}</button>)}
              <strong>Стикеры</strong>
              {stickers.map(icon => <button key={icon} aria-label={'Отправить стикер ' + icon}
                type="button" disabled={hasText || !!file} onClick={() => send.mutate(icon)}>{icon}</button>)}
            </div>}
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
                      if (f && (!f.size || f.size > 8388608)) warn('Выбери непустой файл до 8 МБ')
                      else if (f) attach(f)
                      e.target.value = ''
                    }}
                  />
                </label>
                <button type="button" aria-label="Эмодзи и стикеры" aria-expanded={panel === 'emoji'}
                  onClick={() => showPanel(panel === 'emoji' ? '' : 'emoji')}><Smile size={20}/></button>
                <Textarea
                  name="text"
                  defaultValue={initialText}
                  aria-label="Сообщение"
                  maxLength={4000}
                  placeholder="Сообщение"
                  onChange={(e) => { setHasText(!!e.target.value.trim()); signalTyping(!!e.target.value.trim()) }}
                  onBlur={() => signalTyping(false)}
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
              {!file && !send.isPending && <Voice attach={attach} fail={warn} lock={lock} />}
              {!locked && (
                <button
                  className="submit"
                  aria-label="Отправить"
                  disabled={send.isPending || !hasText || !!file}
                >
                  <Send size={18} />
                </button>
              )}
            </div>
            {!file && (warning || send.error) && <p role="alert">{warning || send.error?.message}</p>}
          </form>
        )}
      </section>
      {admin && <SupportClient ticket={t} topic={ticket => topic(ticket, topics.data)} />}
    </div>
  )
}
function TicketBack({ id }: { id: string }) {
  const { back: [href, label] } = supportNavigation(id, useSearchParams().get('via'))
  return <Link className="backlink" href={href}><ArrowLeft size={17} />{label}</Link>
}

export function Chat({ id, admin = false }: { id: string; admin?: boolean }) {
  const [clientTicket, setClientTicket] = useState<string>()
  const showClient = admin && clientTicket === id
  return (
    <main className={admin ? 'page admin-chat' : 'page user-chat'} data-show-client={showClient || undefined}>
      {admin ? <div className="between chat-links">
        <TicketBack id={id} />
        <button className="client-jump" onClick={() => setClientTicket(showClient ? undefined : id)}>
          {showClient ? <><MessageCircle size={16} /> К переписке</> : <><UsersRound size={16} /> Клиент</>}
        </button>
      </div> : <Heading tools={false} title="Поддержка" />}
      <ConversationView id={id} admin={admin} key={id} />
    </main>
  )
}
