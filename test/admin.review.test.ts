import assert from 'node:assert/strict'
import test from 'node:test'
import { reviewQueue } from '../src/api/review.js'
import { ProPresenterDeviceModel, ProPresenterDeviceRequestModel } from '../src/models/ProPresenterDevice.js'
import { TeamModel } from '../src/models/Team.js'
import { decideDeviceRequest } from '../src/services/proPresenterDevice.service.js'
import type { ResolvedAdminAccess } from '../src/services/adminAccess.service.js'

const access: ResolvedAdminAccess = {
  telegramId: 10101, active: true, bootstrap: false, role: 'admin', permissions: ['review.manage'],
}
const request = { id: 'a', status: 'pending', teamId: 'team', action: 'add', deviceName: 'Новый', toFlow: 8 }
const ids = [1, 2, 3, 4].map((n) => String(n).padStart(24, '0'))

test('review distinguishes additions and replacements and checks the original team and flow', async (t) => {
  t.mock.method(ProPresenterDeviceRequestModel, 'countDocuments', async () => 5)
  const pending = t.mock.method(ProPresenterDeviceRequestModel, 'find', () => ({ sort: () => ({ limit: async () => [
    request, ...ids.map((replacesDeviceId) => ({ ...request, replacesDeviceId })),
  ] }) }))
  t.mock.method(TeamModel, 'find', () => ({ select: async () => [] }))
  const lookup = t.mock.method(ProPresenterDeviceModel, 'find', (query: unknown) => {
    assert.deepEqual(query, { _id: { $in: ids }, status: 'active' })
    return { select: async () => [
      { id: ids[0], teamId: 'team', flowNumber: 8, name: 'Старый' },
      { id: ids[1], teamId: 'team', flowNumber: 7, name: 'Другой поток' },
      { id: ids[2], teamId: 'other', flowNumber: 8, name: 'Чужой' },
    ] }
  })
  await assert.rejects(reviewQueue({ ...access, permissions: [] }), /Недостаточно прав/)
  assert.equal(pending.mock.callCount(), 0)
  const [add, valid, ...blocked] = (await reviewQueue(access, new URLSearchParams('kind=device'))).items
  assert.equal(lookup.mock.callCount(), 1)
  assert.equal(add.title, 'Добавить · Новый · поток №8')
  assert.equal(valid.title, 'Замена устройства · Старый на Новый · поток №8')
  assert.ok(!('blockedReason' in valid) || !valid.blockedReason)
  assert.equal(blocked.length, 3)
  for (const row of blocked) {
    assert.equal(row.title, 'Замена устройства · Новый · поток №8')
    assert.ok('blockedReason' in row && row.blockedReason?.includes('отклонить'))
  }
})

test('a stale replacement cannot grant an extra seat and can still be rejected', async (t) => {
  const stale = { ...request, _id: ids[0], replacesDeviceId: ids[1] }
  t.mock.method(ProPresenterDeviceRequestModel, 'findOneAndUpdate', async () => stale)
  const rollback = t.mock.method(ProPresenterDeviceRequestModel, 'updateOne', async () => {})
  t.mock.method(ProPresenterDeviceModel, 'findOne', async () => null)
  const create = t.mock.method(ProPresenterDeviceModel, 'create', async () => {})
  await assert.rejects(decideDeviceRequest(ids[0], 10101, true), /больше не находится/)
  assert.deepEqual(rollback.mock.calls[0].arguments[1], {
    $set: { status: 'pending', decidedBy: null, decidedAt: null },
  })
  assert.equal(await decideDeviceRequest(ids[0], 10101, false), stale)
  assert.equal(rollback.mock.callCount(), 1)
  assert.equal(create.mock.callCount(), 0)
})

test('review permission alone loads bot history and maps accepted device decisions', async t => {
  const { ProPresenterVerificationModel } = await import('../src/models/ProPresenterVerification.js')
  t.mock.method(TeamModel, 'find', () => ({ select: async () => [] }))
  t.mock.method(ProPresenterDeviceRequestModel, 'countDocuments', async () => 1)
  t.mock.method(ProPresenterVerificationModel, 'countDocuments', async () => 1)
  t.mock.method(ProPresenterDeviceRequestModel, 'find', query => {
    assert.deepEqual(query, { status: 'approved' })
    return { sort: () => ({ limit: async () => [{ ...request, id: ids[0], status: 'approved' }] }) }
  })
  t.mock.method(ProPresenterVerificationModel, 'find', query => {
    assert.deepEqual(query, { status: 'accepted' })
    return { sort: () => ({ limit: async () => [{ id: ids[1], teamId: 'old', flowNumber: 8, status: 'accepted' }] }) }
  })
  const history = await reviewQueue(access, new URLSearchParams('status=accepted'))
  assert.equal(history.total, 2)
  assert.deepEqual(history.items.map(r => [r.kind, r.status]), [['stream', 'accepted'], ['device', 'accepted']])
})
