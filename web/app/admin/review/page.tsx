'use client'
import Link from 'next/link'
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
      <Heading title="Проверки" tools={false}>
        <Link className="textlink" href="/admin">
          Управление
        </Link>
      </Heading>
      <div className="stack">
        {!query.data ? (
          <ErrorState message={query.error?.message} retry={query.refetch} />
        ) : !query.data.length ? (
          <EmptyState title="Заявок на проверку нет" />
        ) : (
          query.data.map((item) => (
            <article key={item.id} className="card panel stack">
              <h2>{item.team}</h2>
              <p>{item.title}</p>
              <small>{date(item.createdAt)}</small>
              {me.permissions.includes(item.kind === 'device' ? 'requests.edit' : 'streams.edit') && (
                <div className="actions">
                  {['Принять', 'Отклонить'].map((label, i) => (
                    <button
                      key={label}
                      disabled={action.isPending}
                      className={i ? 'secondary-button' : 'accent-button'}
                      onClick={() => {
                        if (confirm(label + ' заявку команды «' + item.team + '»?'))
                          action.mutate({
                            path: '/api/admin/review',
                            body: { id: item.id, kind: item.kind, accept: i === 0 },
                          })
                      }}
                    >
                      {label}
                    </button>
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
