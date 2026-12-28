'use client'
import { LayoutSwitch, useCompactLayout } from './layout-switch'
import './payments-mobile.css'
import { usePagedList } from './paged-list'
import { useNoticeTarget } from './inbox'
import { Choice, SearchBox } from './controls'
import { useEffect, useState } from 'react'
import { MessageCircle, ChevronDown, ReceiptText } from 'lucide-react'
import { paymentIcons, type PaymentStatus } from './payment-status'
import { useToast } from './toast'
import { Button } from './ui/button'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogTrigger,
} from './ui/alert-dialog'
import { date, useAction, useHub } from '@/lib/data'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { ProductLogo } from './subscription-card'
import { ReceiptActions } from './receipt-preview'
import type { ReceiptPayment } from '@/lib/receipt-file'
import { WebVisitIcon } from './web-visit-icon'
import { Contact, type Person } from './contact'
import { Textarea } from './ui/textarea'
import { useRouter } from 'next/navigation'
import { Confirm } from './controls'
import Link from 'next/link'
import { UserAvatar } from './user-avatar'
type Payment = ReceiptPayment & {
  operation: string
  person?: Person
  teamName?: string
  renewal: boolean
  userId: number
  productId: string
  teamId: string
  status: PaymentStatus
  rejectionReason?: string
  paymentMethod: string
}
const statuses = { pending: 'На проверке', accepted: 'Принят', rejected: 'Отклонён', processing: 'Обработка' }
const decisions = {
  accept: {
    label: 'Принять',
    title: 'Подтвердить оплату?',
    description: 'После подтверждения команда получит доступ.',
    result: 'Платёж принят',
    tone: 'accepted',
  },
  reject: {
    label: 'Отклонить',
    title: 'Отклонить платёж?',
    description: 'Пользователь увидит причину отказа.',
    result: 'Платёж отклонён',
    tone: 'rejected',
  },
  retry: {
    label: 'Вернуть на проверку',
    title: 'Вернуть платёж на проверку?',
    description: 'Отклонённый платёж снова появится в очереди.',
    result: 'Платёж возвращён на проверку',
    tone: 'pending',
  },
  undo: {
    label: 'Вернуть на проверку',
    title: 'Отменить продление?',
    description: 'Платёж снова появится в очереди на проверку.',
    result: 'Платёж возвращён на проверку',
    tone: 'pending',
  },
} as const

function Decision({ p, action }: { p: Payment; action: keyof typeof decisions }) {
  const [open, setOpen] = useState(false)
  const toast = useToast()
  const { label, title, description, result, tone } = decisions[action]
  const Icon = paymentIcons[tone]
  const save = useAction(() => {
    setOpen(false)
    toast(result, tone)
  })
  const reject = action === 'reject'
  const { me } = useHub()
  return (
    <AlertDialog
      open={open}
      onOpenChange={(v) => {
        if (!save.isPending) setOpen(v)
      }}
    >
      <AlertDialogTrigger asChild>
        <button
          disabled={!me.permissions.includes('payments.manage')}
          className={
            action === 'accept'
              ? 'accent-button approve'
              : reject
                ? 'secondary-button decline'
                : 'secondary-button'
          }
        >
          {label}
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent className="hub-confirm payment-confirm" data-payment={tone}>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <span className="notice-icon">
              <Icon size={21} />
            </span>
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {action === 'accept' && p.productId === 'add_member'
              ? 'В составе команды появится свободное место. Бот отправит администратору ссылку на это же место.'
              : action === 'accept' && p.operation === 'renewal'
                ? 'После подтверждения срок доступа команды продлится.'
                : description}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="payment-summary">
          <ProductLogo id={p.productId} />
          <div className="grow">
            <strong>{p.productName}</strong>
            <small>{!p.teamName && <UserAvatar size="small" id={p.userId} name={p.person?.fio || 'Клиент'} />}
              {p.teamName || p.person?.fio || 'ID ' + p.userId}</small>
          </div>
          <strong>
            {p.amount} {p.currency === 'rub' ? '₽' : '$'}
          </strong>
        </div>
        <form
          className="stack"
          onSubmit={(e) => {
            e.preventDefault()
            if (save.isPending) return
            const reason = String(new FormData(e.currentTarget).get('reason') || '').trim()
            if (reject && !reason) return
            save.mutate({ path: '/api/admin/payments/' + p.id + '/' + action, body: { reason } })
          }}
        >
          {reject && (
            <label>
              Причина отклонения
              <Textarea
                name="reason"
                placeholder="Например, на чеке не видна сумма"
                required
                maxLength={500}
                onChange={(e) =>
                  e.target.setCustomValidity(e.target.value.trim() ? '' : 'Укажи причину отклонения')
                }
              />
            </label>
          )}
          {save.isError && <p role="alert">{save.error.message}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={save.isPending}>
              Отмена
            </AlertDialogCancel>
            <Button
              type="submit"
              className={reject ? 'decline' : action === 'accept' ? 'accent-button approve' : 'accent-button'}
              disabled={save.isPending}
            >
              {save.isPending ? 'Сохранение…' : reject ? 'Отклонить' : 'Подтвердить'}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  )
}
function PaymentRow({ p, admin, remember, grid }: { grid: boolean; p: Payment; admin: boolean; remember?: () => void }) {
  const { me, teams } = useHub()
  const Icon = paymentIcons[p.status]
  const router = useRouter()
  const chat = useAction<{ id: string }>((result) => router.push('/admin/support/' + result.id + '?via=payments'))
  const path = '/api/admin/payments/' + p.id
  const [expanded, expand] = useState(false)
  if (grid && !expanded) return (
    <button id={'payment-' + p.id} className="card payment-tile" aria-expanded={false} onClick={() => expand(true)}>
      <ProductLogo id={p.productId} />
      <strong>{p.productName}</strong>
      <small className="payment-tile-person">
        {admin && p.person?.hasWebVisit !== undefined && <WebVisitIcon visited={p.person.hasWebVisit} />}
        <span>{admin ? p.person?.fio || p.teamName || 'ID ' + p.userId : date(p.createdAt)}</span>
      </small>
      <b>{p.amount} {p.currency === 'rub' ? '₽' : '$'}</b>
      <span className="badge payment-status" data-payment={p.status}><Icon size={13}/>{statuses[p.status]}</span>
    </button>
  )
  return (
    <article id={'payment-' + p.id} className={admin ? 'card panel stack crm-payment' : 'card panel stack'}>
      {grid && <button className="payment-collapse" aria-expanded onClick={() => expand(false)}>Свернуть <ChevronDown size={16}/></button>}
      <div className={admin ? 'payment-head' : 'row receipt-row'}>
        <ProductLogo id={p.productId} />
        <div className="grow">
          <strong>{p.productName}</strong>
          {admin ? (
            <div className="payment-meta">
              <small>
                {p.operation === 'renewal' ? 'Продление' : 'Новая покупка'} ·{' '}
                {new Date(p.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}
              </small>
              <small>{p.paymentMethod}</small>
              <details>
                <summary>
                  ID платежа и команды <ChevronDown size={13} />
                </summary>
                <small>Платёж {p.id}</small>
                <small>Команда {p.teamId}</small>
                <small>Telegram ID {p.userId}</small>
              </details>
            </div>
          ) : (
            <small>
              {date(p.createdAt)} · {teams.find((t) => t.id === p.teamId)?.name || 'Команда'} ·{' '}
              {p.paymentMethod}
            </small>
          )}
        </div>
        {admin && (
          <div className="payer">
            {(!p.person || !me.permissions.includes('users.view')) && <strong>Telegram ID {p.userId}</strong>}
            <Contact
              payment
              onNavigate={remember}
              person={p.person}
              teams={p.teamName ? [{ id: p.teamId, name: p.teamName }] : []}
            />
          </div>
        )}
        <div className={admin ? 'payment-total' : 'payment-result'}>
          <strong>
            {p.amount} {p.currency === 'rub' ? '₽' : '$'}
          </strong>
          <span className="badge payment-status" data-payment={p.status}>
            <Icon size={14} />
            {statuses[p.status]}
          </span>
        </div>
      </div>
      {p.status === 'rejected' && p.rejectionReason && <p>Причина отказа — {p.rejectionReason}</p>}
      {admin ? (
        <div className="actions">
          <Confirm
            title="Открыть обращение или создать новое по платежу?"
            run={() => chat.mutate({ path: path + '/contact' })}
          >
            <button className="secondary-button" disabled={chat.isPending || !me.permissions.includes('support.reply')}>
              <MessageCircle size={16} /> Написать пользователю
            </button>
          </Confirm>
          {!!p.receipt && (
            <ReceiptActions path={path + '/receipt'} payment={p}>
              {p.status === 'pending' && (
                <div className="receipt-decisions">
                  <Decision p={p} action="accept" />
                  <Decision p={p} action="reject" />
                </div>
              )}
            </ReceiptActions>
          )}
          {p.status === 'pending' ? (
            <>
              <Decision p={p} action="accept" />
              <Decision p={p} action="reject" />
            </>
          ) : p.status === 'rejected' || (p.status === 'accepted' && p.renewal) ? (
            <Decision key={p.status} p={p} action={p.status === 'rejected' ? 'retry' : 'undo'} />
          ) : null}
        </div>
      ) : (
        p.status === 'rejected' && (
          <Link className="textlink" href="/support">
            Спросить о платеже
          </Link>
        )
      )}
    </article>
  )
}
type PaymentReturn = { page?: number; id: string; filter: string; term: string }

function saveReturn(key: string, value: PaymentReturn) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value))
  } catch { /* Navigation still works without storage. */ }
}

function readReturn(key: string): PaymentReturn | undefined {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (typeof saved?.id === 'string' && typeof saved.term === 'string' &&
        typeof saved.filter === 'string') return saved
  } catch { /* Storage can be disabled in private browsing. */ }
}

export function Payments({ admin = false, initialFocus = '' }: { admin?: boolean; initialFocus?: string }) {
  const compact = useCompactLayout()
  const [grid, setGrid] = useState(false)
  const target = useNoticeTarget()
  const [previous, setPrevious] = useState(target)
  const { me } = useHub()
  const key = 'hub.payment-return.' + me.telegramId
  const [saved] = useState(() => admin && !target && !initialFocus ? readReturn(key) : undefined)
  const [filter, setFilter] = useState(saved?.filter ?? '')
  const [term, setTerm] = useState(saved?.term ?? '')
  const [focus, setFocus] = useState(target?.id.replace(/^payment-/, '') || initialFocus)
  if (target !== previous) {
    setPrevious(target)
    if (target) {
      setFocus(target.id.replace(/^payment-/, ''))
      setFilter('')
      setTerm('')
    }
  }
  const { query, pagination, top, page } = usePagedList<Payment>(
    admin ? '/api/admin/payments' : '/api/payments',
    { status: filter, q: term, focus }, saved?.page,
  )
  useEffect(() => {
    if (!admin || !query.data) return
    if (target) {
      sessionStorage.removeItem(key)
      return
    }
    const savedRow = readReturn(key)
    if (!savedRow) return
    const frame = requestAnimationFrame(() => {
      sessionStorage.removeItem(key)
      const row = document.getElementById('payment-' + savedRow.id)
      if (!row) return
      row.scrollIntoView({ block: 'center', behavior: 'instant' })
      row.classList.add('payment-return')
      window.setTimeout(() => row.classList.remove('payment-return'), 1800)
    })
    return () => cancelAnimationFrame(frame)
  }, [admin, key, query.data, target])
  const list = query.data?.items || []
  return (
    <section className="stack payment-feed">
      <div ref={top} className="scroll-mt-20">
      {focus && <button className="textlink" onClick={() => setFocus('')}>Все платежи</button>}
      <div className={admin ? 'filters payment-toolbar' : 'filters'}>
        <div className="payment-controls">
        <SearchBox key={focus} label={compact ? "Поиск" : "Найти платёж"} value={term} change={value => { setFocus(''); setTerm(value) }} />
        <Choice
          label="Статус платежа"
          value={filter || 'all'}
          change={(v) => { setFocus(''); setFilter(v === 'all' ? '' : v) }}
          options={{ all: 'Все платежи', ...statuses }}
          icon={id => {
            const Icon = id === 'all' ? ReceiptText : paymentIcons[id as PaymentStatus]
            return <Icon size={16} aria-hidden />
          }}
        />
        {compact && <LayoutSwitch label="Вид платежей" list={!grid} change={list => setGrid(!list)} />}
        </div>
        {admin && pagination}
      </div>
      </div>
      {!admin && pagination}
      {query.error ? <ErrorState retry={query.refetch} message={query.error.message} /> :
        !query.data ? <PageSkeleton rows /> : list.length ? (
        <div className="payment-rows" data-grid={compact && grid}>
        {list.map((p) => <PaymentRow grid={compact && grid} key={p.id} p={p} admin={admin}
          remember={admin ? () => saveReturn(key, { id: p.id, filter, term, page }) : undefined} />)}
        </div>
      ) : (
        <EmptyState art="payments" title="Платежей нет" />
      )}
      {pagination}
    </section>
  )
}
