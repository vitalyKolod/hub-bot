import Link from 'next/link'
import { count } from '@/lib/data'
import { UserAvatar } from './user-avatar'
import { TeamMark } from './team-mark'
import { ProductIcon } from './subscription-card'

export type TeamRow = {
  id: string
  name: string
  memberPreview?: { id: number; name: string }[]
  count: number
  ownerId: number
  products: string[]
  createdAt: string
}

export function TeamDetails({ row: r, choose, disabled }: { row: TeamRow; choose?: () => void; disabled?: boolean }) {
  return (
    <>
      <div className="identity">
        <TeamMark name={r.name} />
        <div>
          <strong>
            {choose ? <button className="person-name text-left" disabled={disabled} onClick={choose}>{r.name}</button>
              : <Link className="person-name" href={'/admin/teams/' + r.id}>{r.name}</Link>}
          </strong>
          <small className="team-members">
            {!!r.memberPreview?.length && (
              <span className="team-avatars">
                {r.memberPreview.map(m => <UserAvatar key={m.id} size="small" id={m.id} name={m.name} />)}
              </span>
            )}
            {count(r.count, ['человек', 'человека', 'человек'])}
          </small>
        </div>
      </div>
      <div className="mini-mark">
        {r.products.length ? (
          r.products.map((p) => (
            <span key={p} title={p}>
              <ProductIcon id={p} />
            </span>
          ))
        ) : (
          <small>Нет подписок</small>
        )}
      </div>
    </>
  )
}
