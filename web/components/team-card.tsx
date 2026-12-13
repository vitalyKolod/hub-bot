import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { Team } from '@/lib/types'
import { count, teamInitials } from '@/lib/data'
export function TeamCard({ team }: { team: Team }) {
  return (
    <Link href={'/teams/' + team.id} className="row">
      <span className="avatar">{teamInitials(team.name)}</span>
      <div className="grow">
        <strong>{team.name}</strong>
        <small>
          {team.viewerRole === 'owner' ? 'Владелец' : 'Участник'} ·{' '}
          {count(team.membersCount, ['участник', 'участника', 'участников'])}
        </small>
      </div>
      <ChevronRight size={18} />
    </Link>
  )
}
