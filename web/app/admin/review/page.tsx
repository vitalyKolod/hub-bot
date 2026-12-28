'use client'
import Link from 'next/link'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { ChevronDown } from 'lucide-react'
import { Contact, type Person } from '@/components/contact'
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
  teamId?: string
  applicant?: Person
  owner?: Person
  reviewer?: Person
  member?: string
  operation?: string
  method?: string
  quantity?: number
  deviceId?: string
}
const statuses = { pending: 'На проверке', accepted: 'Принято', rejected: 'Отклонено' }
const topics = { stream: 'Потоки ProPresenter', device: 'Устройства', waitlist: 'Новые потоки', yandex: 'Яндекс 360', payment: 'Чеки' }
function destination(item: Request) {
  if (item.kind === 'payment') return '/admin/payments?focus=' + item.id
  if (item.kind === 'waitlist') return '/admin/requests'
  if (item.kind === 'yandex') return '/admin/yandex'
}

export default function Review() {
  return <Suspense fallback={<PageSkeleton />}><ReviewList /></Suspense>
}

function ReviewList() {
  const params = useSearchParams()
  const kind = params.get('kind') || 'all'
  const status = params.get('status') || 'all'
  const page = Math.max(0, Number.parseInt(params.get('page') || '0', 10) || 0)
  const search = new URLSearchParams({ kind, status, page: String(page) }).toString()
  function filter(topic: string, state: string, index = 0) {
    window.history.replaceState(null, '', '?' + new URLSearchParams({ kind: topic, status: state, page: String(index) }))
  }
  const setPage = (index: number) => filter(kind, status, index)
  const { me } = useHub(),
    query = useData<{ items: Request[]; total: number; size: number }>(`/api/admin/review?${search}`),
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
          change={value => filter(value, status)} />
        <Choice label="Статус" options={{ all: 'Все статусы', ...statuses }} value={status}
          change={value => filter(kind, value)} />
      </div>
      {(pages > 1 || page > 0) && <ListPagination page={page} pages={pages} onChange={setPage} />}
      <div className="stack">
        {query.isLoading ? <PageSkeleton rows /> : !query.data ? (
          <ErrorState message={query.error?.message} retry={query.refetch} />
        ) : !query.data.items.length ? (
          <EmptyState art="review" title="Заявок на проверку нет" />
        ) : (
          query.data.items.map((item) => (
            <article key={item.kind + item.id} className="card panel stack wrap-anywhere">
              <details className="group">
                <summary className="stack cursor-pointer list-none">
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
              <span className="flex items-center gap-2 text-sm font-semibold">Подробности <ChevronDown size={16} className="group-open:rotate-180" /></span>
                </summary>
                <div className="stack mt-4 border-t border-white/10 pt-4">
                  <small>Заявка · {item.id}</small>
                  {item.member && <p>Участник · {item.member}</p>}
                  {item.deviceId && <p>Устройство · {item.deviceId}</p>}
                  {item.operation && <p>{[item.operation, item.method, item.quantity && 'Устройств · ' + item.quantity].filter(Boolean).join(' · ')}</p>}
                  {item.applicant && <strong>{item.kind === 'yandex' ? 'Профиль участника' : item.kind === 'payment' ? 'Плательщик' : 'Заявитель'}</strong>}
                  {item.kind === 'stream' && !item.applicant && me.permissions.includes('users.view') && <small>Автор заявки не сохранён</small>}
                  <Contact person={item.applicant} payment origin={'/admin/review?' + search}
                    teams={item.teamId ? [{ id: item.teamId, name: item.team }] : []} />
                  {item.owner && item.owner.telegramId !== item.applicant?.telegramId && <>
                    <strong>Текущий владелец команды</strong>
                    <Contact person={item.owner} payment origin={'/admin/review?' + search} />
                  </>}
                  {item.reviewer && <>
                    <strong>Решение принял</strong>
                    <Contact person={item.reviewer} payment origin={'/admin/review?' + search} />
                  </>}
                </div>
              </details>
              {destination(item) && <Link className="textlink" href={destination(item)!}>
                {item.kind === 'payment' ? 'Открыть чек' : 'К заявкам'}
              </Link>}
              {item.status !== 'pending' || destination(item) ? <small>
                {item.decidedBy && (item.reviewer?.fio || 'Администратор ID ' + item.decidedBy)}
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
