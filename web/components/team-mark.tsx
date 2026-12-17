import { Crown } from 'lucide-react'
import { teamInitials } from '@/lib/data'

export function OwnerMark() {
  return <Crown className="owner-mark" aria-label="Администратор команды" size={16} />
}
export function TeamMark({ name, owner }: { name: string; owner?: boolean }) {
  const tone = Array.from(name).reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 5, 0)
  return <span className="avatar team-mark" data-tone={tone}>
    <span aria-hidden>{teamInitials(name)}</span>{owner && <OwnerMark />}
  </span>
}
