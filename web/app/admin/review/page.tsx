'use client'
import { Confirm } from '@/components/controls'
import { ProductIcon } from '@/components/subscription-card'
import { Heading } from '@/components/dashboard'
import { date, useAction, useData, useHub } from '@/lib/data'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui'
type Request = { id: string; kind: 'device' | 'stream'; team: string; title: string; createdAt: string }
export default function Review() {
  const { me } = useHub(),
    query = useData<Request[]>('/api/admin/review'),
    action = useAction()
  if (query.isLoading) return <PageSkeleton />
  return (
    <main className="page">
      <Heading title="Проверки" tools={false} />

      <div className="stack">
        {!query.data ? (
          <ErrorState message={query.error?.message} retry={query.refetch} />
        ) : !query.data.length ? (
          <EmptyState title="Заявок на проверку нет" />
        ) : (
          query.data.map((item) => (
            <article key={item.id} className="card panel stack">
              <h2>
                <ProductIcon id="propresenter" />
                {item.team}
              </h2>
              <p>{item.title}</p>
              <small>{date(item.createdAt)}</small>
              {me.permissions.includes(item.kind === 'device' ? 'requests.edit' : 'streams.edit') && (
                <div className="actions">
                  {['Принять', 'Отклонить'].map((label, i) => (
                    <Confirm
                      key={label}
                      title={label + ' заявку команды «' + item.team + '»?'}
                      run={() =>
                        action.mutate({
                          path: '/api/admin/review',
                          body: { id: item.id, kind: item.kind, accept: i === 0 },
                        })
                      }
                    >
                      <button
                        disabled={action.isPending}
                        className={i ? 'secondary-button' : 'accent-button'}
                      >
                        {label}
                      </button>
                    </Confirm>
                  ))}
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </main>
  )
}
