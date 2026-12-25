import mongoose from 'mongoose'
import assert from 'node:assert/strict'
import test from 'node:test'
import { rolePermissions } from '../src/services/adminAccess.service.js'
import { supportContext, supportHistory } from '../src/api/crm.js'
import { SupportTicketModel } from '../src/models/SupportTicket.js'
import { SupportMessageModel } from '../src/models/SupportMessage.js'
import { PaymentModel } from '../src/models/Payment.js'
import { TeamModel } from '../src/models/Team.js'
import { UserModel } from '../src/models/User.js'

const createdAt = new Date()
const query = (value: unknown) => ({ select: () => ({ lean: async () => value }) })

test('support context follows the ticket owner and limits the data to granted permissions', async t => {
  await assert.rejects(supportContext('ticket', []), /Недостаточно прав/)
  t.mock.method(SupportTicketModel, 'findById', () => query({ userId: 7, createdAt }))
  await assert.rejects(supportHistory('ticket', []), /Недостаточно прав/)
  t.mock.method(SupportTicketModel, 'countDocuments', async () => 2)
  t.mock.method(SupportTicketModel, 'find', (filter: unknown) => {
    assert.deepEqual(filter, { userId: 7, createdAt: { $lt: createdAt } })
    return { sort: () => query([{ _id: 'older' }, { _id: 'oldest' }]) }
  })
  const history = await supportHistory('ticket', ['support.view'])
  assert.deepEqual(history.map(t => t.id), ['older', 'oldest'])
  t.mock.method(SupportTicketModel, 'findOne', (filter: unknown) => {
    assert.deepEqual(filter, { userId: 7, createdAt: { $lt: createdAt } })
    return { sort: () => ({ lean: async () => ({ _id: 'older', status: 'closed' }) }) }
  })
  t.mock.method(SupportMessageModel, 'findOne', (filter: { ticketId: string; senderType: string }) => {
    assert.equal(filter.ticketId, 'older')
    assert.equal(filter.senderType, 'user')
    return { sort: () => query({ text: 'Как продлить подписку?' }) }
  })
  t.mock.method(TeamModel, 'find', () => ({ select: async () => [{
    id: 'one', ownerId: 7, name: 'Team',
    members: [{ telegramId: 7, status: 'active' }, { telegramId: 9, status: 'pending' }],
    subscriptions: new Map([
      ['cmg', { status: 'active', expiresAt: new Date(createdAt.getTime() + 86400000), meta: { password: 'secret' } }],
      ['procontent', { status: 'active', expiresAt: new Date(0) }],
    ]),
  }] }))
  t.mock.method(UserModel, 'find', () => query([{ telegramId: 7, fio: 'Анна' }]))
  t.mock.method(PaymentModel, 'find', (filter: unknown) => {
    assert.deepEqual(filter, { userId: 7, status: 'accepted' })
    return { sort: () => ({ limit: () => query([{ _id: 'paid', productId: 'cmg', amount: 500 }]) }) }
  })
  let recorded = true
  t.mock.method(UserModel, 'exists', async filter => {
    assert.equal(filter.telegramId, 7)
    return recorded ? { _id: 'user' } : null
  })
  t.mock.method(mongoose.model('HubBrowserSession'), 'distinct', async () => [])
  let activity: number[] = []
  t.mock.method(UserModel, 'distinct', async () => activity)
  const full = await supportContext('ticket', rolePermissions('superadmin'))
  assert.equal(full.hasWebVisit, true)
  assert.equal(full.historyCount, 2)
  assert.equal(full.previous?.preview, 'Как продлить подписку?')
  for (const role of ['consultant', 'mentor', 'volunteer', 'yandex', 'admin', 'adminPlus'] as const) {
    const permissions = rolePermissions(role, ['support.reply'])
    const context = await supportContext('ticket', permissions)
    assert.deepEqual(context, full)
    if (role !== 'adminPlus') assert.ok(!permissions.includes('users.edit') && !permissions.includes('teams.edit'))
  }
  await assert.rejects(supportContext('ticket', rolePermissions('mentor')), /Недостаточно прав/)
  assert.deepEqual(full.teams?.[0].members, [{ id: 7, name: 'Анна', owner: true }])
  assert.equal(full.teams?.[0].subscriptions?.length, 1)
  assert.equal(full.purchases?.[0].productId, 'cmg')
  assert.equal(full.purchases?.[0].amount, 500)
  recorded = false
  assert.equal((await supportContext('ticket', ['support.view'])).hasWebVisit, false)
  activity = [7]
  assert.equal((await supportContext('ticket', ['support.view'])).hasWebVisit, true)
  assert.ok(!JSON.stringify(full).includes('secret'))
})
