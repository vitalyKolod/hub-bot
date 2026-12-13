'use client'
import { useParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Crown, UsersRound } from 'lucide-react'
import { Heading, Subscriptions } from '@/components/dashboard'
import { useHub, initials, useAction } from '@/lib/data'
import { useToast } from '@/components/toast'
import { PageSkeleton, EmptyState } from '@/components/ui'
import { FlowButton } from '@/components/flow'
export default function TeamPage() {
  const { id } = useParams<{ id: string }>(),
    { teams, team, select } = useHub(),
    toast = useToast()
  const [target, setTarget] = useState<number>()
  const owner = useAction(() => {
    setTarget(undefined)
    toast('Владение передано')
  })
  const invites = useAction<string[]>()
  useEffect(() => {
    select(id)
  }, [id, select])
  if (!teams.some((t) => t.id === id))
    return (
      <main className="page">
        <EmptyState title="Команда недоступна" action={<Link href="/teams">К командам</Link>} />
      </main>
    )
  if (!team || team.id !== id) return <PageSkeleton />
  const mine = team.viewerRole === 'owner',
    active = team.subscriptions.some((s) => s.status === 'active')
  return (
    <main className="page">
      <Heading title={team.name} tools={false}>
        <Link className="secondary-button" href="/teams">
          Все команды
        </Link>
      </Heading>
      <div className="grid2">
        <section className="card panel">
          <h2>
            <UsersRound />
            Состав · {team.membersCount}
          </h2>
          <div className="rows">
            {team.members.map((m, i) => (
              <div key={m.telegramId} className="row flex-wrap">
                <span className={'avatar a' + (i % 4)}>{initials(m.name)}</span>
                <div className="grow">
                  <strong>{m.name}</strong>
                  <small>
                    {m.username ? '@' + m.username + ' · ' : ''}ID {m.telegramId}
                  </small>
                </div>
                {m.role === 'owner' ? (
                  <span className="over">
                    <Crown size={16} />
                    Владелец
                  </span>
                ) : (
                  mine &&
                  m.status === 'active' && (
                    <button className="textlink" onClick={() => setTarget(m.telegramId)}>
                      Передать права
                    </button>
                  )
                )}
                {target === m.telegramId && mine && (
                  <div className="card panel stack w-full">
                    <p>
                      {m.name} получит управление подписками и составом команды. Ты останешься участником.
                    </p>
                    <div className="actions">
                      <button
                        disabled={owner.isPending}
                        className="accent-button"
                        onClick={() =>
                          owner.mutate({ path: '/api/teams/' + id + '/owner', body: { target } })
                        }
                      >
                        Передать владение
                      </button>
                      <button className="secondary-button" onClick={() => setTarget(undefined)}>
                        Отмена
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
          {mine && (
            <div className="stack mt-5">
              {active ? (
                <FlowButton label="Добавить участника" entry="add_volunteer" teamId={id} />
              ) : (
                <p className="muted">Для приглашения участников нужна активная подписка.</p>
              )}
              <button
                className="secondary-button"
                disabled={invites.isPending}
                onClick={() => invites.mutate({ path: '/api/teams/' + id + '/invites' })}
              >
                Оплаченные приглашения
              </button>
              {invites.data &&
                (invites.data.length ? (
                  invites.data.map((code) => (
                    <div key={code} className="between">
                      <code>{code}</code>
                      <button
                        className="textlink"
                        onClick={async () => {
                          await navigator.clipboard.writeText(code)
                          toast('Код скопирован')
                        }}
                      >
                        Скопировать код
                      </button>
                    </div>
                  ))
                ) : (
                  <p className="muted">Неиспользованных приглашений нет</p>
                ))}
            </div>
          )}
        </section>
        <div className="stack">
          <Subscriptions />
          <FlowButton secondary label="ProPresenter и устройства" entry="team_propresenter" teamId={id} />
        </div>
      </div>
    </main>
  )
}
