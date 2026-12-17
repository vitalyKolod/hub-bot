import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { Team } from '@/lib/types'
import { TeamMark } from './team-mark'
import { count } from '@/lib/data'
export function TeamCard({ team }: { team: Team }) {
  return (
    <Link href={'/teams/' + team.id} className="row">
      <TeamMark name={team.name} owner={team.viewerRole === 'owner'} />
      <div className="grow">
        <strong>{team.name}</strong>
        <small>
          {team.viewerRole === 'owner' ? 'Администратор команды' : 'Участник команды'} ·{' '}
          {count(team.membersCount, ['участник', 'участника', 'участников'])}
        </small>
      </div>
      <ChevronRight size={18} />
    </Link>
  )
}
