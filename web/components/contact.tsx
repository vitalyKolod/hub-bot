'use client'
import { UserAvatar } from './user-avatar'
import { ExternalLink } from 'lucide-react'
import { date, useHub } from '@/lib/data'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CopyId } from './flow'
export type Person = {
  telegramId: number
  username?: string
  fio?: string
  city?: string
  church?: string
  createdAt: string
}
export function Contact({
  person,
  teams = [],
  payment = false,
  onNavigate,
}: {
  payment?: boolean
  onNavigate?: () => void
  person?: Person
  teams?: { name: string; id: string }[]
}) {
  const { me } = useHub()
  const from = '?from=' + encodeURIComponent(usePathname())
  return (
    <div className="contact stack">
      {person && me.permissions.includes('users.view') && (
        <>
          <div>
            <strong className="flex items-center gap-2"><UserAvatar id={person.telegramId} name={person.fio || person.username} />{person.fio || 'Пользователь ХАБ'}</strong>
            <small>
              {[
                person.username && '@' + person.username,
                payment && 'ID ' + person.telegramId,
                !payment && person.city,
                !payment && person.church,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
            {payment && (
              <small>
                {[person.city, person.church, person.createdAt && 'В ХАБ с ' + date(person.createdAt)]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
          </div>
          {!payment && <CopyId value={String(person.telegramId)} />}
          <div className="actions">
            <Link className="secondary-button" onNavigate={onNavigate} href={'/admin/users/' + person.telegramId + from}>
              {payment ? 'Профиль' : 'Профиль и управление'}
            </Link>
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
          <Link className="secondary-button" onNavigate={onNavigate} key={team.id} href={'/admin/teams/' + team.id + from}>
            Команда · {team.name}
          </Link>
        ))}
    </div>
  )
}
