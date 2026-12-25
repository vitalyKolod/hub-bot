import assert from 'node:assert/strict'
import test from 'node:test'
import { Api } from 'grammy'
import { ProductPriceModel } from '../src/models/ProductPrice.js'
import { AdminAccessModel } from '../src/models/AdminAccess.js'
import { TeamModel } from '../src/models/Team.js'
import { UserModel } from '../src/models/User.js'
import { ProPresenterDeviceModel } from '../src/models/ProPresenterDevice.js'
import { auditLogService } from '../src/services/auditLog.service.js'
import { teamOwnerTransferScreen } from '../src/screens/team.js'
import { isTeamMember } from '../src/api/auth/teamAccess.js'
import { serializeSubscription, serializeTeam } from '../src/api/serializers.js'
import { WebError, clientAction } from '../src/api/client.js'
import { webFlow } from '../src/api/workflows.js'

const api = new Api('123456:local-test')
const actor = { id: 121212, first_name: 'Test' }
test('pending members do not have private team access', () => {
  assert.equal(isTeamMember({ members: [{ telegramId: 10, status: 'pending' }] }, 10), false)
  assert.equal(isTeamMember({ members: [{ telegramId: 10, status: 'active' }] }, 10), true)
})
test('subscription expiration is enforced before the reminder job and collection data excludes access details', () => {
  const sub = {
    status: 'active',
    expiresAt: new Date(Date.now() - 1000),
    meta: { email: 'hidden', password: 'hidden', chatLink: 'hidden' },
  }
  assert.equal(serializeSubscription('cmg', sub).status, 'expired')
  const team = serializeTeam(
    {
      _id: '1',
      ownerId: 1,
      members: [{ telegramId: 1, role: 'owner' }],
      subscriptions: new Map([['cmg', sub]]),
    },
    1,
  )
  assert.equal(JSON.stringify(team).includes('hidden'), false)
  assert.equal(team.viewerRole, 'owner')
})
test('web form validation rejects malformed input before writing', async () => {
  for (const [path, input] of [
    ['/api/teams', { name: ' X ' }],
    ['/api/invite', { code: '123' }],
    ['/api/me', { fio: 'A', city: ' ', church: 'B' }],
  ] as const) {
    await assert.rejects(clientAction(path, actor.id, input, api), WebError)
  }
})
test('a workflow accepts only its own latest buttons and checks permissions', async (t) => {
  Object.assign(process.env, {
    BOT_TOKEN: api.token,
    ADMIN_ID: '42',
    ADMIN_IDS: '42',
    PAYMENT_CARD: 'test',
    PAYMENT_SBP: 'test',
    PAYMENT_RECEIVER_NAME: 'test',
  })
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  const step = await webFlow(api, actor, { entry: 'about_payment' })
  assert.ok(step.buttons.length)
  assert.equal(JSON.stringify(step).includes('callback_data'), false)
  const input = { token: step.token, action: 0 }
  await assert.rejects(webFlow(api, { ...actor, id: 121213 }, input), { status: 409 })
  await assert.rejects(webFlow(api, actor, { ...input, action: 9000 }), { status: 422 })
  await assert.rejects(webFlow(api, actor, { token: step.token, text: '/admin' }), { status: 422 })
  await assert.rejects(webFlow(api, actor, { entry: 'admins' }), { status: 403 })
  await assert.rejects(webFlow(api, actor, { entry: 'userCard', teamId: '42' }), { status: 403 })
  await assert.rejects(webFlow(api, actor, { entry: 'teamCard', teamId: '507f1f77bcf86cd799439011' }), { status: 403 })
  const button = step.buttons.find((b) => b.text.includes('ПОДРОБНЕЕ'))
  assert.ok(button)
  const more = await webFlow(api, actor, { ...input, action: button.index })
  assert.notEqual(step.token, more.token)
  assert.deepEqual(more.pagination, { page: 1, total: 5 })
  const back = more.buttons.find((b) => b.text === 'Назад')
  assert.ok(back)
  const previous = await webFlow(api, actor, { token: more.token, action: back.index })
  assert.equal(previous.text, step.text)
  await assert.rejects(webFlow(api, actor, input), { status: 409 })
})

test('CRM transfers ownership to one active member and Telegram sees the new owner', async (t) => {
  const admin = { id: 42, first_name: 'Admin' }
  const teamId = '507f1f77bcf86cd799439011'
  Object.assign(process.env, {
    BOT_TOKEN: api.token, ADMIN_ID: '42', ADMIN_IDS: '42',
    PAYMENT_CARD: 'test', PAYMENT_SBP: 'test', PAYMENT_RECEIVER_NAME: 'test',
  })
  const team = {
    name: 'Команда', ownerId: 10, subscriptions: new Map(),
    members: [
      { telegramId: 10, role: 'owner', status: 'active' },
      { telegramId: 20, role: 'member', status: 'active' },
      { telegramId: 30, role: 'member', status: 'pending' },
      { telegramId: 40, role: 'member', status: 'active' },
    ],
    save: t.mock.fn(async () => {}),
  }
  const people = team.members.map(m => ({ telegramId: m.telegramId, fio: 'Участник ' + m.telegramId }))
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  t.mock.method(TeamModel, 'findById', async () => team)
  t.mock.method(UserModel, 'find', () => Object.assign([...people], { select: () => ({ lean: async () => people }) }))
  t.mock.method(UserModel, 'exists', async () => true)
  t.mock.method(ProPresenterDeviceModel, 'find', () => ({ sort: async () => [] }))
  const log = t.mock.method(auditLogService, 'createLog', async () => ({}))
  const entry = { entry: 'teamCard', teamId }
  const step = await webFlow(api, admin, entry)
  assert.equal(step.card?.kind, 'team')
  assert.deepEqual(step.card.members.filter(m => m.canOwn).map(m => m.id), [20, 40])
  const transfer = { token: step.token, action: step.buttons.find(b => b.kind === 'owner')!.index }
  for (const value of [undefined, '10', '30', '99', ['20', '40']]) {
    await assert.rejects(webFlow(api, admin, { ...transfer, value }), { status: 422 })
  }
  team.members[3].status = 'pending'
  await assert.rejects(webFlow(api, admin, { ...transfer, value: '40' }), { status: 409 })
  assert.equal(team.save.mock.callCount(), 0)
  const stale = await webFlow(api, admin, entry)
  const confirm = { ...transfer, value: '20' }
  const updated = await webFlow(api, admin, confirm)
  assert.equal(updated.card?.kind, 'team')
  assert.equal(updated.card.owner.id, 20)
  assert.deepEqual(team.members.map(m => m.role), ['member', 'owner', 'member', 'member'])
  await assert.rejects(webFlow(api, admin, confirm), { status: 409 })
  await assert.rejects(webFlow(api, admin, { ...confirm, token: stale.token }), { status: 409 })
  assert.equal(team.save.mock.callCount(), 1)
  assert.equal(log.mock.calls[0].arguments[0].actorTelegramId, admin.id)
  await assert.rejects(teamOwnerTransferScreen(10, teamId), /только администратор/)
  assert.match((await teamOwnerTransferScreen(20, teamId)).caption!, /Выберите участника/)

  Object.defineProperty(AdminAccessModel.db, 'readyState', { value: 1, configurable: true })
  t.after(() => { Reflect.deleteProperty(AdminAccessModel.db, 'readyState') })
  let role = 'adminPlus'
  t.mock.method(AdminAccessModel, 'findOne', () => ({ lean: async () => ({ role, permissions: ['teams.view'] }) }))
  const reader = await webFlow(api, actor, entry)
  role = 'admin'
  await assert.rejects(webFlow(api, actor, entry), { status: 403 })
  await assert.rejects(webFlow(api, actor, { entry: 'userCard', teamId: '10' }), { status: 403 })
  await assert.rejects(webFlow(api, actor, { token: reader.token, action: transfer.action, value: '10' }), { status: 403 })
  assert.equal(team.ownerId, 20)
})

test('web broadcast saves an album with one caption and waits for preview', async (t) => {
  Object.assign(process.env, {
    BOT_TOKEN: api.token,
    ADMIN_ID: '42',
    ADMIN_IDS: '42',
    PAYMENT_CARD: 'test',
    PAYMENT_SBP: 'test',
    PAYMENT_RECEIVER_NAME: 'test',
  })
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  const sender = { id: 42, first_name: 'Admin' }
  const telegram = new Api(api.token)
  const sent = t.mock.method(
    telegram,
    'sendMediaGroup',
    async (id: number, album: { caption?: string }[]) => {
      assert.equal(id, sender.id)
      assert.deepEqual(
        album.map((x) => x.caption),
        ['Тест', undefined],
      )
      return [{ message_id: 11 }, { message_id: 12 }]
    },
  )
  const start = await webFlow(telegram, sender, { entry: 'broadcast' })
  const edit = await webFlow(telegram, sender, {
    token: start.token,
    action: start.buttons.find((b) => b.text.includes('Всем'))!.index,
  })
  assert.equal(edit.mode, 'broadcast')
  const pic = { name: 'file.jpg', mime: 'image/jpeg', data: 'dGVzdA==' }
  const upload = { token: edit.token, files: [pic, pic] }
  await assert.rejects(webFlow(telegram, sender, { ...upload, text: 'x'.repeat(1025) }), { status: 422 })
  const draft = await webFlow(telegram, sender, { ...upload, text: 'Тест' })
  assert.equal(sent.mock.callCount(), 1)
  assert.equal(draft.mode, null)
  assert.match(draft.text, /2 сообщений/)
  assert.ok(draft.buttons.some((b) => b.text.includes('Предпросмотр')))
  assert.ok(!draft.buttons.some((b) => b.text.includes('Отправить')))
})

test('Yandex web overview preserves stream names, occupancy and actions across steps', async t => {
  const { Yandex360StreamModel, Yandex360MemberModel, Yandex360RequestModel } = await import('../src/models/Yandex360.js')
  Object.assign(process.env, {
    BOT_TOKEN: api.token, ADMIN_ID: '42', ADMIN_IDS: '42',
    PAYMENT_CARD: 'test', PAYMENT_SBP: 'test', PAYMENT_RECEIVER_NAME: 'test',
  })
  const admin = { id: 42, first_name: 'Admin' }
  const stream = { _id: '507f1f77bcf86cd799439011', name: 'Поток '.repeat(14), status: 'active', capacity: 10 }
  const members = [{ seats: 2 }, { seats: 3 }]
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  t.mock.method(Yandex360StreamModel, 'find', () => ({ sort: () => ({ limit: async () => [stream] }) }))
  t.mock.method(Yandex360StreamModel, 'findById', async () => stream)
  t.mock.method(Yandex360MemberModel, 'find', () => Object.assign([...members], { select: () => ({ lean: async () => members }) }))
  t.mock.method(Yandex360RequestModel, 'countDocuments', async () => 1)
  t.mock.method(Yandex360RequestModel, 'find', () => ({ sort: () => ({ limit: async () =>
    [{ _id: '507f1f77bcf86cd799439012', proposedEmail: 'demo@example.org' }] }) }))
  await assert.rejects(webFlow(api, actor, { entry: 'yandex' }), { status: 403 })
  const list = await webFlow(api, admin, { entry: 'yandex' })
  assert.equal(list.yandex?.view, 'list')
  const card = list.yandex.streams[0]
  assert.equal(card.name, stream.name)
  assert.equal(card.occupied, 5)
  assert.equal(card.members, 2)
  assert.equal(list.yandex.pending, 1)
  assert.ok(!JSON.stringify(list).includes('y360:'))
  const detail = await webFlow(api, admin, { token: list.token, action: card.index })
  assert.equal(detail.yandex?.view, 'stream')
  const click = (step: typeof list, kind: string) =>
    webFlow(api, admin, { token: step.token, action: step.buttons.find(b => b.kind === kind)!.index })
  const queue = await click(await click(detail, 'admin'), 'queue')
  assert.equal(queue.yandex?.view, 'queue')
  assert.equal(queue.buttons[0].text, 'demo@example.org')
  const create = await click(await click(queue, 'admin'), 'newstream')
  assert.equal(create.yandex?.view, 'create')
  assert.equal(create.mode, 'text')
})

test('CRM superadmins toggle mentor support and consultants cannot open access management', async t => {
  Object.assign(process.env, {
    BOT_TOKEN: api.token, ADMIN_ID: '42', ADMIN_IDS: '42',
    PAYMENT_CARD: 'test', PAYMENT_SBP: 'test', PAYMENT_RECEIVER_NAME: 'test',
  })
  const manager = { id: 42, first_name: 'Admin' }
  const record = { telegramId: 99, role: 'mentor', active: true, permissions: [] as string[] }
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  t.mock.method(UserModel, 'findOne', async () => ({ fio: 'Участник' }))
  t.mock.method(AdminAccessModel, 'find', () => ({ sort: async () => [{ ...record, toObject: () => record }] }))
  t.mock.method(AdminAccessModel, 'findOne', ({ telegramId }: { telegramId: number }) => ({
    lean: async () => telegramId === actor.id ? { role: 'consultant' } : record,
  }))
  const write = t.mock.method(AdminAccessModel, 'findOneAndUpdate', async (_filter: unknown, update: { $addToSet?: { permissions: string } }) => {
    record.permissions = update.$addToSet ? [update.$addToSet.permissions] : []
    return record
  })
  t.mock.method(auditLogService, 'createLog', async () => ({}))
  async function rights(user: typeof actor) {
    const list = await webFlow(api, user, { entry: 'admins' })
    const card = await webFlow(api, user, { token: list.token, action: list.buttons.find(b => b.personId === 99)!.index })
    assert.equal(card.fields?.personId, 99)
    const role = card.fields!.rows.find(r => r.label === 'Роль')!
    assert.equal(role.index >= 0, user === manager)
    return webFlow(api, user, { token: card.token, action: card.buttons.find(b => b.text.includes('Права доступа'))!.index })
  }
  const initial = await rights(manager)
  const [edit] = initial.accessGroups![0].options
  assert.equal(edit.label, 'Обращения')
  assert.equal(edit.enabled, false)
  // Opening the list in another tab must not invalidate an existing card.
  await webFlow(api, manager, { entry: 'admins' })
  const changed = await webFlow(api, manager, { token: initial.token, action: edit.index })
  await assert.rejects(webFlow(api, manager, { token: initial.token, action: edit.index }), { status: 409 })
  assert.deepEqual(record.permissions, ['support.reply'])
  const group = changed.accessGroups![0]
  assert.ok(group.options.every(o => o.enabled))
  await webFlow(api, manager, { token: changed.token, action: group.options[0].index })
  assert.deepEqual(record.permissions, [])
  Object.defineProperty(AdminAccessModel.db, 'readyState', { value: 1, configurable: true })
  t.after(() => { Reflect.deleteProperty(AdminAccessModel.db, 'readyState') })
  await assert.rejects(rights(actor), { status: 403 })
  assert.equal(write.mock.callCount(), 2)
})

test('Yandex participant picker confirms the selected HUB user in the opened stream', async t => {
  const { Yandex360StreamModel, Yandex360MemberModel, Yandex360RequestModel } = await import('../src/models/Yandex360.js')
  const stream = { _id: 'a'.repeat(24), name: 'Поток 17', status: 'active', capacity: 10 }
  Object.assign(process.env, { BOT_TOKEN: api.token, ADMIN_ID: '42', ADMIN_IDS: '42',
    PAYMENT_CARD: 'test', PAYMENT_SBP: 'test', PAYMENT_RECEIVER_NAME: 'test' })
  Object.defineProperty(AdminAccessModel.db, 'readyState', { value: 1, configurable: true })
  t.after(() => { Reflect.deleteProperty(AdminAccessModel.db, 'readyState') })
  t.mock.method(AdminAccessModel, 'findOne', () => ({ lean: async () => ({ role: 'yandex', active: true }) }))
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  t.mock.method(Yandex360StreamModel, 'find', () => ({ sort: () => ({ limit: async () => [stream] }) }))
  t.mock.method(Yandex360StreamModel, 'findById', async id => id === stream._id ? stream : null)
  t.mock.method(Yandex360MemberModel, 'find', () => Object.assign([], { select: () => ({ lean: async () => [] }) }))
  t.mock.method(Yandex360RequestModel, 'countDocuments', async () => 0)
  t.mock.method(UserModel, 'findOne', async ({ telegramId }) => telegramId === 77 ? { fio: 'Анна' } : null)
  const list = await webFlow(api, actor, { entry: 'yandex' })
  const card = await webFlow(api, actor, { token: list.token, action: list.buttons.find(b => b.kind === 's')!.index })
  const picker = await webFlow(api, actor, { token: card.token, action: card.buttons.find(b => b.kind === 'newmember')!.index })
  assert.equal(picker.picker, 'yandex')
  assert.equal(picker.mode, null)
  const confirmation = await webFlow(api, actor, { token: picker.token, selection: 77 })
  assert.match(confirmation.text, /Анна.*Поток 17/)
  assert.ok(confirmation.buttons.some(b => b.kind === 'assignconfirm'))
  await assert.rejects(webFlow(api, actor, { entry: 'teamCard', teamId: stream._id }), { status: 403 })
})

test('user card opens team picker and binds selection to the original user', async t => {
  Object.assign(process.env, { BOT_TOKEN: api.token, ADMIN_ID: '42', ADMIN_IDS: '42',
    PAYMENT_CARD: 'test', PAYMENT_SBP: 'test', PAYMENT_RECEIVER_NAME: 'test' })
  const manager = { id: 42, first_name: 'Admin' }
  const team = { _id: 'c'.repeat(24), name: 'Хор', ownerId: 55, subscriptions: new Map(), members: [] as { telegramId: number }[], save: async () => {} }
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  t.mock.method(UserModel, 'findOne', async () => ({ telegramId: 77, fio: 'Анна', city: 'Москва', church: 'Храм', firstWebVisitAt: new Date() }))
  t.mock.method(UserModel, 'exists', async () => true)
  t.mock.method(TeamModel, 'find', async () => team.members.length ? [team] : [])
  t.mock.method(TeamModel, 'findById', async id => id === team._id ? team : null)
  t.mock.method(auditLogService, 'createLog', async () => ({}))
  const card = await webFlow(api, manager, { entry: 'userCard', teamId: '77' })
  assert.ok(card.card?.kind === 'user' && card.card.hasWebVisit)
  const picker = await webFlow(api, manager, { token: card.token, action: card.buttons.find(b => b.kind === 'addteam')!.index })
  assert.equal(picker.picker, 'team')
  assert.equal(picker.mode, null)
  const updated = await webFlow(api, manager, { token: picker.token, selection: team._id, telegramId: 12 })
  assert.equal(team.members[0].telegramId, 77)
  assert.ok(updated.card?.kind === 'user' && updated.card.teams[0].name === 'Хор')
  const creator = await webFlow(api, manager, { token: updated.token, action: updated.buttons.find(b => b.kind === 'ct')!.index })
  assert.equal(creator.teamCreator?.city, 'Москва')
})
