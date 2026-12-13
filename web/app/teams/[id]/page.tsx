'use client'
import { UserAvatar } from '@/components/user-avatar'
import { useParams } from 'next/navigation'
import { Confirm } from '@/components/controls'
import { useEffect } from 'react'
import Link from 'next/link'
import { Crown, UsersRound } from 'lucide-react'
import { Heading, Subscriptions } from '@/components/dashboard'
import { useHub, useAction } from '@/lib/data'
import { useToast } from '@/components/toast'
import { PageSkeleton, EmptyState } from '@/components/ui'
import { FlowButton } from '@/components/flow'
export default function TeamPage() {
  const { id } = useParams<{ id: string }>(),
    { teams, team, select, me } = useHub(),
    toast = useToast()
  const owner = useAction(() => toast('Владение передано'))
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
      <Heading title={team.name} tools={false} />

      <div className="grid2">
        <section className="card panel">
          <h2>
            <UsersRound />
            Состав · {team.membersCount}
          </h2>
          <div className="rows">
            {team.members.map((m) => (
              <div key={m.telegramId} className="row flex-wrap">
                <UserAvatar key={m.telegramId} id={m.telegramId} name={m.name}
                  scope={'/api/teams/' + team.id + '/members/' + m.telegramId + '/avatar'} />
                <div className="grow">
                  <strong>
                    {m.name}
                    {m.telegramId === me.telegramId ? ' (вы)' : ''}
                  </strong>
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
                    <Confirm
                      title="Передать права владельца?"
                      description={
                        m.name +
                        ' получит управление подписками и составом команды «' +
                        team.name +
                        '». Ты останешься участником.'
                      }
                      run={() =>
                        owner.mutate({ path: '/api/teams/' + id + '/owner', body: { target: m.telegramId } })
                      }
                    >
                      <button className="textlink" disabled={owner.isPending}>
                        Передать права
                      </button>
                    </Confirm>
                  )
                )}
              </div>
            ))}
          </div>
          {mine && (
            <div className="actions team-controls mt-5">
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
        </div>
      </div>
    </main>
  )
}
