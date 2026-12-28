'use client'
import { CreateTeam } from '@/components/create-team'
import { TelegramContact } from '@/components/telegram-contact'
import { DeleteTeam, TeamTitle } from '@/components/team-settings'
import { UserAvatar } from '@/components/user-avatar'
import { useParams, useSearchParams } from 'next/navigation'
import { Confirm } from '@/components/controls'
import { useEffect } from 'react'
import Link from 'next/link'
import { teamRoles } from '@/lib/team-roles'
import { OwnerMark } from '@/components/team-mark'
import { UsersRound, UserRoundMinus } from 'lucide-react'
import { Heading } from '@/components/dashboard'
import { useHub, useAction } from '@/lib/data'
import { useToast } from '@/components/toast'
import { PageSkeleton, EmptyState } from '@/components/ui'
import { TeamInvitations } from '@/components/team-invitations'
export default function TeamPage() {
  const { id } = useParams<{ id: string }>(),
    { teams, team, select, me } = useHub(),
    toast = useToast()
  const back: [string, string] = useSearchParams().get('via') === 'home'
    ? ['/', 'На главную']
    : ['/teams', 'К командам']
  const remove = useAction(() => toast('Участник удалён. Место снова свободно.'))
  const owner = useAction(() => toast('Права администратора переданы'))
  useEffect(() => {
    select(id)
  }, [id, select])
  if (!teams.some((t) => t.id === id))
    return (
      <main className="page">
        <EmptyState art="access" title="Команда недоступна" action={<Link href={back[0]}>{back[1]}</Link>} />
      </main>
    )
  if (!team || team.id !== id) return <PageSkeleton />
  const mine = team.viewerRole === 'owner'
  return (
    <main className="page">
      <Heading back={back} tools={false} title={mine ? <TeamTitle key={id} id={id} name={team.name} /> : team.name} />

      <CreateTeam key={id} compact />
      <section className="card panel">
        <h2>
          <UsersRound />
          Состав · {team.membersCount}
        </h2>
        <p className="team-access">
          <strong>{teamRoles[team.viewerRole].label}</strong>
          {teamRoles[team.viewerRole].description}
        </p>
        <div className="rows">
          {team.members.map((m) => (
            <div key={m.telegramId} className="row flex-wrap">
              <span className="person-mark">
                <UserAvatar key={m.telegramId} id={m.telegramId} name={m.name}
                  scope={'/api/teams/' + team.id + '/members/' + m.telegramId + '/avatar'} />
                {m.role === 'owner' && <OwnerMark />}
              </span>
              <div className="grow">
                <strong>
                  {me.permissions.includes('users.view')
                    ? <Link className="person-name" href={'/admin/users/' + m.telegramId + '?from=/teams/' + team.id}>{m.name}</Link>
                    : <TelegramContact className="person-name" id={m.telegramId}>{m.name}</TelegramContact>}
                  {m.telegramId === me.telegramId ? ' (вы)' : ''}
                </strong>
                <small>
                  {m.username ? '@' + m.username + ' · ' : ''}ID {m.telegramId}
                </small>
              </div>
              {m.role !== 'owner' && mine &&
                m.status === 'active' && (
                  <div className="team-member-actions">
                  <Confirm
                    title="Передать права администратора?"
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
                    <button className="textlink" disabled={owner.isPending || remove.isPending}>
                      Передать права
                    </button>
                  </Confirm>
                  <Confirm title="Удалить участника?"
                    description={m.name + ' потеряет доступ к команде «' + team.name + '». На это место можно будет пригласить другого человека без повторной оплаты.'}
                    run={() => remove.mutate({ path: '/api/teams/' + id + '/remove-member', body: { target: m.telegramId } })}>
                    <button className="remove-member" aria-label={'Удалить из команды · ' + m.name}
                      title="Удалить из команды" disabled={owner.isPending || remove.isPending}>
                      <UserRoundMinus size={18} />
                    </button>
                  </Confirm>
                  </div>
              )}
            </div>
          ))}
        </div>
        {mine && <TeamInvitations id={id} />}
      </section>
      {mine && <div className="grid mx-[calc(var(--pad)+1px)]"><DeleteTeam key={id} id={id} name={team.name} /></div>}
    </main>
  )
}
