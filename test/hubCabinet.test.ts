import test from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { Api } from 'grammy'
import { webFlow } from '../src/api/workflows.js'
import { ProductPriceModel } from '../src/models/ProductPrice.js'
import { parseCb } from '../src/core/callback.js'
import { parsePublication } from '../src/api/publication.js'
import { publish } from '../src/api/notifications.js'
import { auditDetails, directory } from '../src/api/crm.js'
import { telegramParts, deliverPublication } from '../src/services/telegramPublication.js'
import { TeamModel } from '../src/models/Team.js'
import { UserModel } from '../src/models/User.js'
import { PaymentModel } from '../src/models/Payment.js'
import { SupportTicketModel } from '../src/models/SupportTicket.js'
import { ProPresenterDeviceModel } from '../src/models/ProPresenterDevice.js'
import { ProPresenterStreamModel } from '../src/models/ProPresenterStream.js'
import { teamProPresenterScreen } from '../src/screens/team.js'
import { reopenSupportTicket } from '../src/services/support.service.js'
import { auditLogService } from '../src/services/auditLog.service.js'

const api = new Api('12345:test')
const content = { label: 'Новости', message: ['а'.repeat(4100), { tag: 'a', href: 'https://example.org/', children: ['Читать'] }],
  order: ['title','message','cover','buttons'], buttons: [{ label: 'Открыть', href: 'https://example.org/' }] }

test('publication retains editable label, long text and links, delivers once and counts failures', async t => {
  const parsed = parsePublication(content)
  assert.throws(() => parsePublication({ ...content, label: ' ' }))
  const parts = telegramParts(parsed.content, 'Заголовок', false)
  assert.equal(parts.messages.length, 2)
  assert.match(parts.messages[0], /^Новости\nЗаголовок/)
  assert.match(parts.messages[1], /Читать \(https:/)
  const send = t.mock.method(api, 'sendMessage', async (id: number) => { if (id === 2) throw Error() })
  const result = await deliverPublication(api, [1,2,1], parts)
  assert.deepEqual(result, { delivered: 1, failed: 1 })
  assert.equal(send.mock.callCount(), 3)
  assert.deepEqual(send.mock.calls[1].arguments[2].reply_markup.inline_keyboard, [content.buttons.map(({ label, href }) => ({ text: label, url: href }))])
})

test('Hub-only publication and repeated Telegram submission do not duplicate delivery', async t => {
  const seen = new Set()
  t.mock.method(mongoose.model('HubAnnouncement'), 'create', async ({ _id }) => {
    if (seen.has(_id)) throw { code: 11000 }
    seen.add(_id)
  })
  t.mock.method(auditLogService, 'createLog', async () => {})
  const users = t.mock.method(UserModel, 'distinct', async () => [77])
  const send = t.mock.method(api, 'sendMessage', async () => {})
  const data = { kind: 'broadcast', title: 'Проверка', content: { ...content, message: ['Тест'] } }
  await publish(42, data, api)
  assert.equal(users.mock.callCount(), 0)
  assert.equal(send.mock.callCount(), 0)
  const draft = { ...data, telegram: true, requestId: '01234567-89ab-cdef-0123-456789abcdef' }
  await publish(42, draft, api)
  await publish(42, draft, api)
  assert.equal(send.mock.callCount(), 1)
  await new Promise(resolve => setTimeout(resolve, 55))
})

test('only the author can reopen their closed ticket, preserving thread and context', async t => {
  const ticket = { id: 'ticket', threadId: 7, userId: 42, cardMessageId: 22 }
  let closed = true
  t.mock.method(SupportTicketModel, 'findOneAndUpdate', async filter => {
    assert.equal(filter.status, 'closed')
    if (filter.userId !== 42 || !closed) return null
    closed = false
    return ticket
  })
  t.mock.method(TeamModel, 'find', () => ({ select: async () => [] }))
  const reopen = t.mock.method(api, 'reopenForumTopic', async () => true)
  t.mock.method(api, 'editMessageReplyMarkup', async () => true)
  t.mock.method(api, 'sendMessage', async () => true)
  assert.equal(await reopenSupportTicket(api, 'ticket', 11, 'user'), null)
  assert.equal(await reopenSupportTicket(api, 'ticket', 42, 'user'), ticket)
  assert.equal(await reopenSupportTicket(api, 'ticket', 42, 'user'), null)
  assert.equal(reopen.mock.callCount(), 1)
  assert.equal(reopen.mock.calls[0].arguments[1], 7)
})

test('stream list uses current membership, unexpired access and selected flow only', async t => {
  const id = 'a'.repeat(24)
  const sub = { status: 'active', expiresAt: new Date(Date.now()+86400000), meta: { flowNumber: 10 } }
  t.mock.method(TeamModel, 'findById', async () => ({ ownerId: 42, members: [{ telegramId: 43, status: 'active' }],
    name: 'Команда', subscriptions: new Map([['propresenter', sub]]) }))
  t.mock.method(PaymentModel, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterStreamModel, 'find', async () => [{ flowNumber: 10, status: 'active', password: 'secret' }])
  t.mock.method(ProPresenterDeviceModel, 'find', filter => ({ sort: async () => {
    assert.equal(filter.status, 'active')
    if (filter.teamId) return []
    assert.equal(filter.flowNumber, 10)
    return Array.from({ length: 11 }, (_, i) => ({ name: 'Экран ' + i, teamId: 'hidden' }))
  }}))
  const home = await teamProPresenterScreen(43, id)
  const button = home.keyboard.inline_keyboard.flat().find(b => b.text.includes('Все устройства'))
  assert.ok(button && 'callback_data' in button)
  assert.ok(Buffer.byteLength(button.callback_data) <= 64)
  const input = String(parseCb(button.callback_data)?.p)
  const view = await teamProPresenterScreen(43, input)
  assert.match(view.caption, /Экран 8/)
  assert.doesNotMatch(view.caption, /secret|hidden|Экран 10/)
  assert.match((await teamProPresenterScreen(42, id + '.10.1')).caption, /Экран 10/)
  await assert.rejects(teamProPresenterScreen(41, input))
  await assert.rejects(teamProPresenterScreen(42, id + '.11.0'))
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  Object.assign(process.env, { BOT_TOKEN: api.token, ADMIN_ID: '99', PAYMENT_CARD: 'test', PAYMENT_SBP: 'test', PAYMENT_RECEIVER_NAME: 'test' })
  const actor = { id: 43, first_name: 'Member' }
  const start = await webFlow(api, actor, { entry: 'team_propresenter', teamId: id })
  const list = start.buttons.find(button => button.text.includes('Все устройства'))
  assert.ok(list)
  const web = await webFlow(api, actor, { token: start.token, action: list.index })
  assert.match(web.text, /Экран 8/)
  assert.doesNotMatch(web.text, /secret|hidden/)
  sub.expiresAt = new Date(0)
  await assert.rejects(teamProPresenterScreen(43, input))
})

test('user filters require access, apply to totals and results, logs exclude private fields', async t => {
  const access = { telegramId: 42, role: 'admin' as const, permissions: ['users.view' as const], bootstrap: false, active: true }
  const params = new URLSearchParams('kind=users&group=without')
  await assert.rejects(directory({ ...access, permissions: [] }, params), { status: 403 })
  t.mock.method(TeamModel, 'aggregate', async () => [{ _id: 42 }])
  const find = t.mock.method(UserModel, 'find', () => ({
    sort() { return this }, skip() { return this }, limit() { return this }, select() { return this }, lean: async () => [],
  }))
  const count = t.mock.method(UserModel, 'countDocuments', async () => 0)
  await directory(access, params)
  assert.deepEqual(find.mock.calls[0].arguments[0].telegramId, { $nin: [42] })
  assert.deepEqual(find.mock.calls[0].arguments, count.mock.calls[0].arguments)
  params.set('group', 'with')
  await directory(access, params)
  assert.deepEqual(find.mock.calls[1].arguments[0].telegramId, { $in: [42] })
  assert.deepEqual(auditDetails({ flowNumber: 10, password: 'hidden', previousValue: 'secret' }), ['Поток · 10'])
})
