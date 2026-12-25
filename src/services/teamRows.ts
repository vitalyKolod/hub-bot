import type { TeamModel } from '../models/Team.js'
import { UserModel } from '../models/User.js'

export async function teamRows(teams: InstanceType<typeof TeamModel>[], showPeople: boolean) {
  const previews = teams.map(t => t.members.slice(0, 5).map(m => m.telegramId))
  const ids = [...new Set(teams.flatMap((t, i) => [t.ownerId, ...previews[i]]))]
  const users = showPeople && ids.length ? await UserModel.find({ telegramId: { $in: ids } })
    .select('telegramId fio username').lean() : []
  const people = new Map(users.map(user => [user.telegramId, user]))
  const now = Date.now()
  return teams.map((t, i) => ({
    id: t.id,
    name: t.name,
    createdAt: t.createdAt,
    ownerId: t.ownerId,
    owner: people.get(t.ownerId)?.fio,
    count: t.members.length,
    memberPreview: previews[i].flatMap(id => {
      const person = people.get(id)
      return person ? [{ id, name: person.fio || person.username || 'Участник' }] : []
    }),
    products: [...t.subscriptions.entries()]
      .filter(([, s]) => s.status === 'active' && s.expiresAt && s.expiresAt.getTime() > now)
      .map(([p]) => p),
  }))
}
