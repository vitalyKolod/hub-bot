'use client'
import { ExternalLink } from 'lucide-react'
import { useHub } from '@/lib/data'
import { FlowButton } from './flow'
export type Person = {
  telegramId: number
  username?: string
  fio?: string
  city?: string
  church?: string
  createdAt: string
}
export function Contact({ person, teams = [] }: { person?: Person; teams?: { name: string; id: string }[] }) {
  const { me } = useHub()
  return (
    <div className="contact stack">
      {person && me.permissions.includes('users.view') && (
        <>
          <div>
            <strong>{person.fio || 'Пользователь HUB'}</strong>
            <small>
              {[
                person.username && '@' + person.username,
                'ID ' + person.telegramId,
                person.city,
                person.church,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </div>
          <div className="actions">
            <FlowButton
              label="Профиль и управление"
              secondary
              entry="userCard"
              teamId={String(person.telegramId)}
            />
            <a
              target="_blank"
              rel="noreferrer"
              className="textlink"
              href={
                person.username
                  ? 'https://t.me/' + encodeURIComponent(person.username)
                  : 'tg://user?id=' + person.telegramId
              }
            >
              Telegram <ExternalLink size={14} />
            </a>
          </div>
        </>
      )}
      {me.permissions.includes('teams.view') &&
        teams.map((team) => (
          <FlowButton
            key={team.id}
            secondary
            label={'Команда · ' + team.name}
            teamId={team.id}
            entry="teamCard"
          />
        ))}
    </div>
  )
}
