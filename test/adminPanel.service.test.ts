import assert from 'node:assert/strict'
import test from 'node:test'

import { CartModel } from '../src/models/Cart.js'
import { ProPresenterWaitlistModel } from '../src/models/ProPresenterWaitlist.js'
import { SupportTicketModel } from '../src/models/SupportTicket.js'
import { ProPresenterDeviceModel, ProPresenterDeviceRequestModel } from '../src/models/ProPresenterDevice.js'
import { TeamModel } from '../src/models/Team.js'
import { TeamInviteModel } from '../src/models/TeamInvite.js'
import { UserModel } from '../src/models/User.js'
import { adminDeleteUser, adminGetAllStreamCounts, adminUpdateStream } from '../src/services/adminPanel.service.js'
import { AuditLogModel } from '../src/models/AuditLog.js'
import { Yandex360MemberModel, Yandex360RequestModel } from '../src/models/Yandex360.js'
import { ProPresenterStreamModel } from '../src/models/ProPresenterStream.js'

test('stream list counts teams and registered unique users across flows with batched reads', async (t) => {
  let teamFilter: any
  let userFilter: any
  t.mock.method(TeamModel as any, 'find', (filter: any) => {
    teamFilter = filter
    return { select: () => ({ lean: async () => [
      { ownerId: 10, members: [{ telegramId: 20, status: 'active' }, { telegramId: 30, status: 'pending' }], subscriptions: { propresenter: { meta: { flowNumber: 7 } } } },
      { ownerId: 20, members: [{ telegramId: 10, status: 'active' }], subscriptions: { propresenter: { meta: { flowNumber: 7 } } } },
      { ownerId: 40, members: [{ telegramId: 20, status: 'active' }], subscriptions: { propresenter: { meta: { flowNumber: 12 } } } },
    ] }) }
  })
  t.mock.method(UserModel as any, 'find', (filter: any) => {
    userFilter = filter
    return { select: () => ({ lean: async () => [{ telegramId: 10 }, { telegramId: 20 }, { telegramId: 40 }] }) }
  })

  const counts = await adminGetAllStreamCounts([7, 12, 15])
  assert.deepEqual(teamFilter, {
    'subscriptions.propresenter.status': 'active',
    'subscriptions.propresenter.meta.flowNumber': { $in: [7, 12, 15] },
  })
  assert.deepEqual(userFilter, { telegramId: { $in: [10, 20, 40] }, reg: 'done' })
  assert.deepEqual(counts.get(7), { teamCount: 2, userCount: 2 })
  assert.deepEqual(counts.get(12), { teamCount: 1, userCount: 2 })
  assert.equal(counts.has(15), false)
})

test('changing stream credentials updates active and expired team copies', async (t) => {
  let filter: any
  let update: any
  t.mock.method(ProPresenterStreamModel as any, 'findOneAndUpdate', async () => ({ flowNumber: 20 }))
  t.mock.method(TeamModel as any, 'updateMany', async (f: any, u: any) => {
    filter = f
    update = u
    return { modifiedCount: 2 }
  })
  await adminUpdateStream(20, { email: 'new@example.com', password: 'test-value' })
  assert.deepEqual(filter, {
    'subscriptions.propresenter.meta.flowNumber': 20,
    'subscriptions.propresenter.status': { $in: ['active', 'expired'] },
  })
  assert.deepEqual(update, { $set: {
    'subscriptions.propresenter.meta.email': 'new@example.com',
    'subscriptions.propresenter.meta.password': 'test-value',
  } })
})

function execQuery(result: any) {
  const promise = Promise.resolve(result)
  return {
    exec: () => promise,
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  }
}

test('adminDeleteUser removes owned data while preserving surviving-team resources', async (t) => {
  const targetId = 700
  const events: string[] = []
  const inviteUpdates: any[] = []
  const waitlistUpdates: any[] = []
  t.mock.method(AuditLogModel as any, 'create', async (payload: any) => ({
    ...payload,
    createdAt: new Date(),
  }))

  t.mock.method(UserModel as any, 'findOne', () => ({
    select: async () => ({ _id: 'user-doc' }),
  }))
  t.mock.method(TeamModel as any, 'find', () => ({
    select: async () => [{ _id: { toString: () => 'owned-team' } }],
  }))
  t.mock.method(TeamModel as any, 'findById', (teamId: string) => ({
    select: async () => {
      if (teamId === 'owned-team') return { _id: 'owned-team' }
      if (teamId === 'surviving-team') return { _id: 'surviving-team', ownerId: 701 }
      return null
    },
  }))
  t.mock.method(TeamModel as any, 'deleteOne', async () => {
    events.push('owned-team-deleted')
    return { deletedCount: 1 }
  })
  t.mock.method(TeamModel as any, 'updateMany', async () => ({ modifiedCount: 2 }))

  t.mock.method(TeamInviteModel as any, 'find', (filter: any) => {
    if (filter.teamId === 'owned-team') {
      return { select: () => ({ lean: async () => [] }) }
    }
    return {
      select: async () => [
        {
          _id: 'invite-id',
          teamId: 'surviving-team',
          code: 'ABCDEFGH',
        },
      ],
    }
  })
  t.mock.method(TeamInviteModel as any, 'deleteMany', () => execQuery({ deletedCount: 1 }))
  t.mock.method(TeamInviteModel as any, 'updateOne', async (filter: any, update: any) => {
    inviteUpdates.push({ filter, update })
    return { modifiedCount: 1 }
  })
  t.mock.method(TeamInviteModel as any, 'updateMany', async () => ({ modifiedCount: 1 }))
  t.mock.method(TeamInviteModel as any, 'deleteOne', async () => ({ deletedCount: 1 }))

  t.mock.method(ProPresenterWaitlistModel as any, 'find', () => ({
    select: async () => [{ _id: 'wait-id', teamId: 'surviving-team' }],
  }))
  t.mock.method(ProPresenterWaitlistModel as any, 'deleteMany', () =>
    execQuery({ deletedCount: 1 })
  )
  t.mock.method(ProPresenterWaitlistModel as any, 'updateOne', async (filter: any, update: any) => {
    waitlistUpdates.push({ filter, update })
    return { modifiedCount: 1 }
  })
  t.mock.method(ProPresenterWaitlistModel as any, 'deleteOne', async () => ({ deletedCount: 1 }))
  for (const model of [ProPresenterDeviceModel, ProPresenterDeviceRequestModel]) {
    t.mock.method(model as any, 'updateMany', (filter: any) => {
      assert.equal(filter.teamId, 'owned-team')
      return execQuery({ modifiedCount: 1 })
    })
  }
  t.mock.method(CartModel as any, 'deleteMany', () => execQuery({ deletedCount: 1 }))
  t.mock.method(SupportTicketModel as any, 'deleteMany', async () => ({ deletedCount: 3 }))
  t.mock.method(UserModel.collection as any, 'updateMany', async () => ({ modifiedCount: 1 }))
  t.mock.method(Yandex360MemberModel as any, 'find', (filter: any) => {
    assert.deepEqual(filter, { $or: [{ telegramId: targetId }, { userId: 'user-doc' }] })
    return { select: async () => [{ _id: 'yandex-member' }] }
  })
  t.mock.method(Yandex360RequestModel as any, 'deleteMany', async (filter: any) => {
    assert.deepEqual(filter, { memberId: { $in: ['yandex-member'] } })
    events.push('yandex-requests-deleted')
    return { deletedCount: 2 }
  })
  t.mock.method(Yandex360MemberModel as any, 'deleteMany', async (filter: any) => {
    assert.deepEqual(filter, { _id: { $in: ['yandex-member'] } })
    events.push('yandex-member-deleted')
    return { deletedCount: 1 }
  })
  t.mock.method(UserModel as any, 'deleteOne', async () => {
    events.push('user-deleted')
    return { deletedCount: 1 }
  })

  const result = await adminDeleteUser(targetId)

  assert.deepEqual(events, ['owned-team-deleted', 'yandex-requests-deleted', 'yandex-member-deleted', 'user-deleted'])
  assert.deepEqual(inviteUpdates, [
    { filter: { _id: 'invite-id' }, update: { $set: { createdBy: 701 } } },
  ])
  assert.deepEqual(waitlistUpdates, [
    { filter: { _id: 'wait-id' }, update: { $set: { requestedBy: 701 } } },
  ])
  assert.deepEqual(result, {
    ownedTeamsDeleted: 1,
    teamMembershipsRemoved: 2,
    invitesReassigned: 1,
    inviteHistoryAnonymized: 1,
    waitlistEntriesReassigned: 1,
    supportTicketsDeleted: 3,
    yandexMembershipsDeleted: 1,
    yandexRequestsDeleted: 2,
  })
})
