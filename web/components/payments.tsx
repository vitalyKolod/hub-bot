'use client'
import { useState } from 'react'
import { date, useAction, useData, useHub } from '@/lib/data'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { ProductIcon } from './subscription-card'
import { FileButton } from './flow'
import Link from 'next/link'
type Payment = {
  renewal: boolean
  id: string
  userId: number
  productName: string
  productId: string
  teamId: string
  status: 'pending' | 'processing' | 'accepted' | 'rejected'
  amount: number
  currency: string
  createdAt: string
  receipt: unknown
  rejectionReason?: string
  paymentMethod: string
}
const statuses = { pending: 'На проверке', accepted: 'Принят', rejected: 'Отклонён', processing: 'Обработка' }
function PaymentRow({ p, admin }: { p: Payment; admin: boolean }) {
  const { me, teams } = useHub(),
    [decision, setDecision] = useState(''),
    save = useAction(() => setDecision(''))
  const path = '/api/admin/payments/' + p.id
  return (
    <article className="card panel stack">
      <div className="row flex-wrap">
        <ProductIcon id={p.productId} />
        <div className="grow">
          <strong>{p.productName}</strong>
          <small>
            {date(p.createdAt)} ·{' '}
            {admin ? 'ID ' + p.userId : teams.find((t) => t.id === p.teamId)?.name || 'Команда'} ·{' '}
            {p.paymentMethod}
          </small>
        </div>
        <strong>
          {p.amount} {p.currency === 'rub' ? '₽' : '$'}
        </strong>
        <span className={'badge ' + (p.status === 'accepted' ? 'active' : p.status)}>
          {statuses[p.status]}
        </span>
      </div>
      {p.rejectionReason && <p>Причина отказа — {p.rejectionReason}</p>}
      {admin ? (
        <div className="actions">
          {!!p.receipt && <FileButton path={path + '/receipt'} label="Скачать чек" />}
          {me.permissions.includes('payments.manage') &&
            (!decision ? (
              p.status === 'pending' ? (
                <>
                  <button className="accent-button" onClick={() => setDecision('accept')}>
                    Принять
                  </button>
                  <button className="secondary-button" onClick={() => setDecision('reject')}>
                    Отклонить
                  </button>
                </>
              ) : p.status === 'rejected' || (p.status === 'accepted' && p.renewal) ? (
                <button
                  className="secondary-button"
                  onClick={() => setDecision(p.status === 'rejected' ? 'retry' : 'undo')}
                >
                  Вернуть на проверку
                </button>
              ) : null
            ) : (
              <form
                className="stack w-full"
                onSubmit={(e) => {
                  e.preventDefault()
                  save.mutate({
                    path: path + '/' + decision,
                    body: { reason: new FormData(e.currentTarget).get('reason') },
                  })
                }}
              >
                {decision === 'reject' ? (
                  <textarea name="reason" placeholder="Причина отклонения" required maxLength={500} />
                ) : (
                  <p>
                    {decision === 'accept'
                      ? 'Подтвердить оплату и выдать доступ?'
                      : 'Вернуть платёж на проверку?'}
                  </p>
                )}
                <div className="actions">
                  <button disabled={save.isPending} className="accent-button">
                    Подтвердить
                  </button>
                  <button type="button" className="secondary-button" onClick={() => setDecision('')}>
                    Отмена
                  </button>
                </div>
              </form>
            ))}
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
    [filter, setFilter] = useState(admin ? 'pending' : '')
  if (query.isLoading) return <PageSkeleton />
  if (!query.data) return <ErrorState retry={query.refetch} message={query.error?.message} />
  const list = query.data.filter((p) => !filter || p.status === filter)
  return (
    <section className="stack">
      <select
        className="control"
        aria-label="Статус платежа"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
      >
        <option value="">Все платежи</option>
        {Object.entries(statuses).map(([v, label]) => (
          <option key={v} value={v}>
            {label}
          </option>
        ))}
      </select>
      {list.length ? (
        list.map((p) => <PaymentRow key={p.id} p={p} admin={admin} />)
      ) : (
        <EmptyState title="Платежей нет" />
      )}
    </section>
  )
}
