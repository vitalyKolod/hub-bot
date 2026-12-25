import { RollingValue } from './hub-motion'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { Team } from '@/lib/types'
import { TeamMark } from './team-mark'
import { teamRoles } from '@/lib/team-roles'
import { count } from '@/lib/data'
export function TeamCard({ team }: { team: Team }) {
  return (
    <Link href={'/teams/' + team.id} className="row">
      <TeamMark name={team.name} owner={team.viewerRole === 'owner'} />
      <div className="grow">
        <strong>{team.name}</strong>
        <small>
          {teamRoles[team.viewerRole].label} ·{' '}
          <RollingValue text={count(team.membersCount, ['участник', 'участника', 'участников'])}/>
        </small>
      </div>
      <ChevronRight size={18} />
    </Link>
  )
}
