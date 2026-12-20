'use client'
import Link from 'next/link'
import { useState } from 'react'
import { ListPagination } from '@/components/list-pagination'
import { Choice, Confirm } from '@/components/controls'
import { ProductIcon } from '@/components/subscription-card'
import { Heading } from '@/components/dashboard'
import { date, useAction, useData, useHub } from '@/lib/data'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui'
type Request = {
  id: string
  kind: keyof typeof topics
  product?: string
  team: string
  title: string
  createdAt: string
  status: 'pending' | 'processing' | 'accepted' | 'rejected'
  decidedAt?: string
  decidedBy?: number
  rejectionReason?: string
  blockedReason?: string
}
const statuses = { pending: 'На проверке', accepted: 'Принято', rejected: 'Отклонено' }
const topics = { stream: 'Потоки ProPresenter', device: 'Устройства', waitlist: 'Новые потоки', yandex: 'Яндекс 360', payment: 'Чеки' }
function destination(item: Request) {
  if (item.kind === 'payment') return '/admin/payments?focus=' + item.id
  if (item.kind === 'waitlist') return '/admin/requests'
  if (item.kind === 'yandex') return '/admin/yandex'
}

export default function Review() {
  const [kind, setKind] = useState('all')
  const [status, setStatus] = useState('all')
  const [page, setPage] = useState(0)
  const { me } = useHub(),
    query = useData<{ items: Request[]; total: number; size: number }>(`/api/admin/review?kind=${kind}&status=${status}&page=${page}`),
    action = useAction()
  const options = {
    all: 'Все темы', stream: topics.stream, device: topics.device,
    ...(me.permissions.includes('requests.view') && { waitlist: topics.waitlist }),
    ...(me.permissions.includes('yandex.manage') && { yandex: topics.yandex }),
    ...(me.permissions.includes('payments.view') && { payment: topics.payment }),
  }
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.size)) : 1
  return (
    <main className="page">
      <Heading title="Проверки" tools={false} />

      <div className="filters flex-wrap">
        <Choice label="Тема" options={options} value={kind}
          change={value => { setKind(value); setPage(0) }} />
        <Choice label="Статус" options={{ all: 'Все статусы', ...statuses }} value={status}
          change={value => { setStatus(value); setPage(0) }} />
      </div>
      {(pages > 1 || page > 0) && <ListPagination page={page} pages={pages} onChange={setPage} />}
      <div className="stack">
        {query.isLoading ? <PageSkeleton /> : !query.data ? (
          <ErrorState message={query.error?.message} retry={query.refetch} />
        ) : !query.data.items.length ? (
          <EmptyState title="Заявок на проверку нет" />
        ) : (
          query.data.items.map((item) => (
            <article key={item.kind + item.id} className="card panel stack wrap-anywhere">
              <div className="between flex-wrap">
                <small>{topics[item.kind]}</small>
                <strong className={item.status === 'pending' ? 'text-orange-400' : 'muted'}>{item.status === 'processing' ? 'В обработке' : item.kind === 'waitlist' && item.status === 'rejected' ? 'Отменено' : statuses[item.status]}</strong>
              </div>
              <h2>
                <ProductIcon id={item.product || (item.kind === 'yandex' ? 'yandex_360' : 'propresenter')} />
                {item.team}
              </h2>
              <p>{item.title}</p>
              {item.blockedReason && <p role="status" className="muted">{item.blockedReason}</p>}
              <small>{date(item.createdAt)}</small>
              {item.rejectionReason && <p>{item.rejectionReason}</p>}
              {destination(item) && <Link className="textlink" href={destination(item)!}>
                {item.kind === 'payment' ? 'Открыть чек' : 'К заявкам'}
              </Link>}
              {item.status !== 'pending' || destination(item) ? <small>
                {item.decidedBy && 'Администратор ID ' + item.decidedBy}
                {item.status !== 'pending' && item.decidedAt && (item.decidedBy ? ' · ' : '') + date(item.decidedAt)}
              </small> : <div className="actions">
                {[true, false].map((accept) => {
                  if (accept && item.blockedReason) return null
                  const label = accept ? 'Принять' : 'Отклонить'
                  return (
                    <Confirm
                      key={label}
                      title={label + ' заявку команды «' + item.team + '»?'}
                      run={() =>
                        action.mutate(
                          { path: '/api/admin/review', body: { id: item.id, kind: item.kind, accept } },
                          { onError: () => void query.refetch(), onSuccess: () => { if (status === 'pending' && page && query.data?.items.length === 1) setPage(page - 1) } },
                        )
                      }
                    >
                      <button
                        disabled={action.isPending || !me.permissions.includes('review.manage')}
                        className={accept ? 'accent-button' : 'secondary-button'}
                      >
                        {label}
                      </button>
                    </Confirm>
                  )
                })}
              </div>}
            </article>
          ))
        )}
      </div>
    </main>
  )
}
