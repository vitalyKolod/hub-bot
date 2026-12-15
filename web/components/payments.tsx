'use client'
import { Choice, SearchBox } from './controls'
import { useState } from 'react'
import { MessageCircle, ChevronDown } from 'lucide-react'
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
import { date, useAction, useData, useHub } from '@/lib/data'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { ProductLogo } from './subscription-card'
import { ReceiptActions } from './receipt-preview'
import type { ReceiptPayment } from '@/lib/receipt-file'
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
  return (
    <AlertDialog
      open={open}
      onOpenChange={(v) => {
        if (!save.isPending) setOpen(v)
      }}
    >
      <AlertDialogTrigger asChild>
        <button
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
              ? 'После подтверждения бот пришлёт ссылку для приглашения участника.'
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
function PaymentRow({ p, admin }: { p: Payment; admin: boolean }) {
  const { me, teams } = useHub()
  const Icon = paymentIcons[p.status]
  const router = useRouter()
  const chat = useAction<{ id: string }>((result) => router.push('/admin/support/' + result.id + '?via=payments'))
  const path = '/api/admin/payments/' + p.id
  return (
    <article className={admin ? 'card panel stack crm-payment' : 'card panel stack'}>
      <div className={admin ? 'payment-head' : 'row flex-wrap'}>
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
              person={p.person}
              teams={p.teamName ? [{ id: p.teamId, name: p.teamName }] : []}
            />
          </div>
        )}
        <div className={admin ? 'payment-total' : 'contents'}>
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
          {me.permissions.includes('support.reply') && (
            <Confirm
              title="Открыть обращение или создать новое по платежу?"
              run={() => chat.mutate({ path: path + '/contact' })}
            >
              <button className="secondary-button" disabled={chat.isPending}>
                <MessageCircle size={16} /> Написать пользователю
              </button>
            </Confirm>
          )}
          {!!p.receipt && (
            <ReceiptActions path={path + '/receipt'} payment={p}>
              {me.permissions.includes('payments.manage') && p.status === 'pending' && (
                <div className="receipt-decisions">
                  <Decision p={p} action="accept" />
                  <Decision p={p} action="reject" />
                </div>
              )}
            </ReceiptActions>
          )}
          {me.permissions.includes('payments.manage') &&
            (p.status === 'pending' ? (
              <>
                <Decision p={p} action="accept" />
                <Decision p={p} action="reject" />
              </>
            ) : p.status === 'rejected' || (p.status === 'accepted' && p.renewal) ? (
              <Decision key={p.status} p={p} action={p.status === 'rejected' ? 'retry' : 'undo'} />
            ) : null)}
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
export function Payments({ admin = false }: { admin?: boolean }) {
  const query = useData<Payment[]>(admin ? '/api/admin/payments' : '/api/payments'),
    [filter, setFilter] = useState('')
  const [term, setTerm] = useState('')
  if (query.isLoading) return <PageSkeleton />
  if (!query.data) return <ErrorState retry={query.refetch} message={query.error?.message} />
  const needle = term.trim().toLowerCase()
  const list = query.data
    .filter(
      (p) =>
        (!filter || p.status === filter) &&
        [p.productName, p.id, p.userId, p.teamId, p.person?.fio, p.person?.username, p.teamName]
          .join(' ')
          .toLowerCase()
          .includes(needle),
    )
    .sort((a, b) => (admin ? Number(b.status === 'pending') - Number(a.status === 'pending') : 0))
  return (
    <section className="stack">
      <div className="filters">
        <SearchBox label="Найти платёж" value={term} change={setTerm} />
        <Choice
          label="Статус платежа"
          value={filter || 'all'}
          change={(v) => setFilter(v === 'all' ? '' : v)}
          options={{ all: 'Все платежи', ...statuses }}
        />
      </div>
      {list.length ? (
        list.map((p) => <PaymentRow key={p.id} p={p} admin={admin} />)
      ) : (
        <EmptyState title="Платежей нет" />
      )}
    </section>
  )
}
