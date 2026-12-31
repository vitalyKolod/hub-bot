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

test('registration day uses Moscow midnights for both list and count, preserving search and paging', async t => {
  const admin: ResolvedAdminAccess = {
    telegramId: 10, active: true, bootstrap: false, role: 'admin', permissions: ['users.view'],
  }
  const params = new URLSearchParams('kind=users&registered=2024-02-29&q=Москва&page=1&order=oldest')
  const day = { $gte: new Date('2024-02-28T21:00:00Z'), $lt: new Date('2024-02-29T21:00:00Z') }
  const find = t.mock.method(UserModel, 'find', query => {
    assert.deepEqual(query.createdAt, day)
    assert.equal(query.reg, 'done')
    assert.ok(query.$or.some((item: { city?: RegExp }) => item.city?.test('Москва')))
    return {
      sort(order: unknown) { assert.deepEqual(order, { createdAt: 1, _id: 1 }); return this },
      skip(n: number) { assert.equal(n, 15); return this },
      limit() { return this }, select() { return this }, lean: async () => [],
    }
  })
  t.mock.method(UserModel, 'countDocuments', async query => {
    assert.deepEqual(query.createdAt, day)
    return 16
  })
  await assert.rejects(directory({ ...admin, permissions: [] }, params), { status: 403 })
  assert.equal((await directory(admin, params)).total, 16)
  for (const invalid of ['2025-02-29', '2099-01-01', 'bad']) {
    params.set('registered', invalid)
    await assert.rejects(directory(admin, params), { status: 422 })
  }
  assert.equal(find.mock.callCount(), 1)
})
