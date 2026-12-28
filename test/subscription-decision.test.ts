import test from 'node:test'
import assert from 'node:assert/strict'
import { Api } from 'grammy'
import { clientAction } from '../src/api/client.js'
import { teamOverview } from '../src/api/serializers.js'
import { TeamModel } from '../src/models/Team.js'
import { CartModel } from '../src/models/Cart.js'
import { PaymentModel } from '../src/models/Payment.js'
import { ProPresenterDeviceModel } from '../src/models/ProPresenterDevice.js'
import { ProPresenterRenewalCampaignModel, ProPresenterRenewalSeatModel } from '../src/models/ProPresenterRenewal.js'
import { updateDeviceRenewalDecision } from '../src/services/proPresenterRenewal.service.js'

const api = new Api('12345:test')
const expiresAt = new Date(Date.now() + 7 * 86400000)

test('only the owner can decline the current term and a new term resets the decision', async t => {
  const team = new TeamModel({ name: 'Команда', ownerId: 1, members: [{ telegramId: 2 }],
    subscriptions: { cmg: { status: 'active', expiresAt } } })
  const payments: object[] = []
  t.mock.method(TeamModel, 'findById', async () => team)
  t.mock.method(ProPresenterDeviceModel, 'find', () => ({ sort: async () => [] }))
  t.mock.method(CartModel, 'findOne', async () => null)
  t.mock.method(PaymentModel, 'find', () => ({ sort: async () => payments }))
  const write = t.mock.method(TeamModel, 'updateOne', async (filter, update) => {
    assert.equal(filter.ownerId, 1)
    if (update.$set) team.renewalDeclines.set('cmg', update.$set['renewalDeclines.cmg'])
    else team.renewalDeclines.delete('cmg')
    return { matchedCount: 1 }
  })
  const url = '/api/teams/' + team.id + '/renewal'
  const body = { product: 'cmg', expiresAt: expiresAt.toISOString(), decline: true }
  await assert.rejects(clientAction(url, 2, body, api), { status: 403 })
  await assert.rejects(clientAction(url, 1, { ...body, expiresAt: new Date(0).toISOString() }, api), { status: 409 })
  payments.push({ productId: 'cmg', operation: 'renewal', status: 'pending' })
  await assert.rejects(clientAction(url, 1, body, api), { status: 409 })
  assert.equal(write.mock.callCount(), 0)
  payments.pop()
  const read = async () => (await teamOverview(team, 1, new Map())).subscriptions[0]
  await clientAction(url, 1, body, api)
  assert.equal((await read()).renewalDeclined, true)
  assert.equal((await read()).status, 'active')
  assert.equal((await read()).expiresAt, body.expiresAt)
  await clientAction(url, 1, { ...body, decline: false }, api)
  assert.equal((await read()).renewalDeclined, false)
  await clientAction(url, 1, body, api)
  team.subscriptions.get('cmg')!.expiresAt = new Date(+expiresAt + 365 * 86400000)
  assert.equal((await read()).renewalDeclined, false)
})

test('ProPresenter decline and undo preserve independent choices and paid or pending devices', async t => {
  const devices = ['none', 'yes', 'no', 'yes', 'yes', 'yes'].map((vote, i) => ({
    vote, active: i !== 5, paymentStatus: i === 3 ? 'paid' : i === 4 ? 'pending' : 'none',
  }))
  const campaign = { _id: 'abc', id: 'abc' }
  t.mock.method(ProPresenterRenewalCampaignModel, 'find', async filter => {
    assert.equal(filter.status, 'active')
    assert.ok(filter.cycleEndsAt.$gte <= expiresAt && filter.cycleEndsAt.$lt > expiresAt)
    return [campaign]
  })
  t.mock.method(ProPresenterRenewalSeatModel, 'findOne', async filter => {
    assert.deepEqual(filter, { campaignId: 'abc', teamId: 'team' })
    return { devices, async save() {} }
  })
  await updateDeviceRenewalDecision(api, 'team', expiresAt, true)
  assert.deepEqual(devices.map(d => d.vote), ['no', 'no', 'no', 'yes', 'yes', 'yes'])
  await updateDeviceRenewalDecision(api, 'team', expiresAt, false)
  assert.deepEqual(devices.map(d => d.vote), ['none', 'yes', 'no', 'yes', 'yes', 'yes'])
})
