import assert from 'node:assert/strict'
import test from 'node:test'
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
  const limited = await supportContext('ticket', ['support.view'])
  assert.equal(limited.historyCount, 2)
  assert.equal(limited.previous?.preview, 'Как продлить подписку?')
  assert.equal(limited.purchases, undefined)
  assert.equal(limited.teams, undefined)
  t.mock.method(TeamModel, 'find', () => ({ select: async () => [{
    id: 'one', ownerId: 7, name: 'Team',
    members: [{ telegramId: 7, status: 'active' }, { telegramId: 9, status: 'pending' }],
    subscriptions: new Map([
      ['cmg', { status: 'active', expiresAt: new Date(Date.now() + 86400000), meta: { password: 'secret' } }],
      ['procontent', { status: 'active', expiresAt: new Date(0) }],
    ]),
  }] }))
  const teams = await supportContext('ticket', ['support.view', 'teams.view'])
  assert.equal(teams.teams?.[0].members, undefined)
  assert.equal(teams.teams?.[0].subscriptions, undefined)
  t.mock.method(UserModel, 'find', () => query([{ telegramId: 7, fio: 'Анна' }]))
  t.mock.method(PaymentModel, 'find', (filter: unknown) => {
    assert.deepEqual(filter, { userId: 7, status: 'accepted' })
    return { sort: () => ({ limit: () => query([{ _id: 'paid', productId: 'cmg', amount: 500 }]) }) }
  })
  const full = await supportContext('ticket', ['support.view', 'teams.view', 'users.view', 'subscriptions.view', 'payments.view'])
  assert.deepEqual(full.teams?.[0].members, [{ id: 7, name: 'Анна', owner: true }])
  assert.equal(full.teams?.[0].subscriptions?.length, 1)
  assert.equal(full.purchases?.[0].productId, 'cmg')
  assert.equal(full.purchases?.[0].amount, 500)
  assert.ok(!JSON.stringify(full).includes('secret'))
})
