import assert from 'node:assert/strict'
import test from 'node:test'
import { Api } from 'grammy'
import { ProductPriceModel } from '../src/models/ProductPrice.js'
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
