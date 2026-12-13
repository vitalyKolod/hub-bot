import assert from 'node:assert/strict'
import test from 'node:test'
import { directory } from '../src/api/crm.js'
import { TeamModel } from '../src/models/Team.js'
import { UserModel } from '../src/models/User.js'
import type { ResolvedAdminAccess } from '../src/services/adminAccess.service.js'

test('team directory limits avatar previews without shortening the count or exposing restricted profiles', async t => {
  const params = new URLSearchParams('kind=teams')
  const admin: ResolvedAdminAccess = {
    telegramId: 10, active: true, bootstrap: false, role: 'admin', permissions: ['teams.view'],
  }
  const team = {
    id: 'team', name: 'Команда', ownerId: 1, subscriptions: new Map(),
    members: [1, 2, 3, 4, 5, 6].map(telegramId => ({ telegramId })),
  }
  t.mock.method(TeamModel, 'find', () => ({
    sort() { return this }, skip() { return this }, limit() { return this },
    select: async () => [team],
  }))
  t.mock.method(TeamModel, 'countDocuments', async () => 1)
  const users = t.mock.method(UserModel, 'find', ({ telegramId }) => {
    assert.deepEqual(telegramId.$in, [1, 2, 3, 4, 5])
    const profiles = team.members.map(m => ({ ...m, fio: 'Участник ' + m.telegramId, city: 'Москва' }))
    return { select: () => ({ lean: async () => profiles }) }
  })

  await assert.rejects(directory({ ...admin, permissions: ['users.view'] }, params), { status: 403 })
  const restricted = await directory(admin, params)
  assert.equal(users.mock.callCount(), 0)
  assert.ok('memberPreview' in restricted.items[0])
  assert.deepEqual(restricted.items[0].memberPreview, [])
  assert.equal(restricted.items[0].count, 6)

  const result = await directory({ ...admin, permissions: ['teams.view', 'users.view'] }, params)
  assert.equal(users.mock.callCount(), 1)
  assert.ok('memberPreview' in result.items[0])
  assert.equal(result.items[0].count, 6)
  assert.deepEqual(result.items[0].memberPreview, [1, 2, 3, 4, 5].map(id => ({ id, name: 'Участник ' + id })))
})
