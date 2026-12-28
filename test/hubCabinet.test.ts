import test from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { Api } from 'grammy'
import { webFlow } from '../src/api/workflows.js'
import { ProductPriceModel } from '../src/models/ProductPrice.js'
import { parseCb } from '../src/core/callback.js'
import { parsePublication } from '../src/api/publication.js'
import { publish } from '../src/api/notifications.js'
import { directory, paymentPeople } from '../src/api/crm.js'
import { telegramParts, deliverPublication } from '../src/services/telegramPublication.js'
import { TeamModel } from '../src/models/Team.js'
import { UserModel } from '../src/models/User.js'
import { PaymentModel } from '../src/models/Payment.js'
import { SupportTicketModel } from '../src/models/SupportTicket.js'
import { ProPresenterWaitlistModel } from '../src/models/ProPresenterWaitlist.js'
import { ProPresenterDeviceModel, ProPresenterDeviceRequestModel } from '../src/models/ProPresenterDevice.js'
import { ProPresenterRenewalCampaignModel } from '../src/models/ProPresenterRenewal.js'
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
  const seats = [{ assignedFlowNumber: 10, deviceCount: 3 }]
  t.mock.method(ProPresenterWaitlistModel, 'find', () => ({ then: resolve => resolve(seats), sort: async () => seats }))
  t.mock.method(ProPresenterDeviceRequestModel, 'find', () => ({ sort: async () => [] }))
  const sub = { status: 'active', expiresAt: new Date(Date.now()+86400000), meta: { flowNumber: 10 } }
  t.mock.method(TeamModel, 'findById', async () => ({ ownerId: 42, members: [{ telegramId: 43, status: 'active' }],
    name: 'Команда', subscriptions: new Map([['propresenter', sub]]) }))
  t.mock.method(PaymentModel, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterRenewalCampaignModel, 'find', () => ({ select: () => ({ lean: async () => [{ flowNumber: 10, priceUsd: 38 }] }) }))
  t.mock.method(ProPresenterStreamModel, 'find', async () => [{ flowNumber: 10, status: 'active', capacity: 20, password: 'secret' }])
  t.mock.method(ProPresenterDeviceModel, 'find', filter => ({ sort: async () => {
    assert.equal(filter.status, 'active')
    if (filter.teamId) return []
    assert.equal(filter.flowNumber, 10)
    return Array.from({ length: 11 }, (_, i) => ({ name: 'Экран ' + i, teamId: i === 10 ? id : 'hidden' }))
  }}))
  const home = await teamProPresenterScreen(43, id)
  assert.match(home.caption, /продление 38 \$/)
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
  assert.equal(web.devicePanel?.view, 'stream')
  assert.equal(web.devicePanel.capacity, 20)
  assert.equal(web.devicePanel.rows.length, 11)
  assert.deepEqual(web.devicePanel.rows[0], { name: 'Экран 10', own: true })
  assert.doesNotMatch(JSON.stringify(web), /secret|hidden/)
  for (const user of [actor, { id: 42, first_name: 'Owner' }]) {
    const home = await webFlow(api, user, { entry: 'team_propresenter', teamId: id })
    assert.equal(home.devicePanel?.view, 'activation')
    assert.equal(home.devicePanel.total, 3)
    const manage = home.buttons.find(b => b.text === 'УСТРОЙСТВА')!
    const screen = await webFlow(api, user, { token: home.token, action: manage.index })
    assert.equal(screen.devicePanel?.view, 'devices')
    const group = screen.devicePanel.flows[0]
    assert.equal(group.total, 3)
    assert.equal(group.devices.length, 0)
    if (user === actor) assert.equal(group.add, undefined)
    else {
      assert.equal(group.add, 0)
      const add = await webFlow(api, user, { token: screen.token, action: group.add })
      assert.equal(add.mode, 'text')
      assert.match(add.text, /Поток №10/)
      assert.equal(add.devicePanel, undefined)
    }
  }
  sub.expiresAt = new Date(0)
  await assert.rejects(teamProPresenterScreen(43, input))
})

test('user filters require access, apply to totals and results', async t => {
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
})

test('ProPresenter web confirms status, keeps closed streams and assigns only the selected team', async t => {
  const { ProPresenterRenewalCampaignModel } = await import('../src/models/ProPresenterRenewal.js')
  const { ProPresenterWaitlistModel } = await import('../src/models/ProPresenterWaitlist.js')
  const { adminGetStream, adminGetTeamsInStream } = await import('../src/services/adminPanel.service.js')
  Object.assign(process.env, {
    BOT_TOKEN: api.token, ADMIN_ID: '42', ADMIN_IDS: '42',
    PAYMENT_CARD: 'test', PAYMENT_SBP: 'test', PAYMENT_RECEIVER_NAME: 'test',
  })
  const admin = { id: 42, first_name: 'Admin' }
  const stream = { flowNumber: 7, capacity: 30, status: 'active', email: 'test@example.org', password: 'hidden' }
  const team = { _id: 'a'.repeat(24), name: 'Команда', ownerId: 55, members: [], save: async () => {},
    subscriptions: new Map([['propresenter', { status: 'active', meta: { flowNumber: 2 } }]]) }
  const members = () => team.subscriptions.get('propresenter')?.meta.flowNumber === 7 ? [team] : []
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  t.mock.method(ProPresenterStreamModel, 'find', () => ({ sort: async () => [stream] }))
  t.mock.method(ProPresenterStreamModel, 'findOne', async () => stream)
  const update = t.mock.method(ProPresenterStreamModel, 'findOneAndUpdate', async (filter, patch) => {
    assert.deepEqual(filter, { flowNumber: 7 })
    assert.deepEqual(Object.keys(patch.$set), ['status'])
    return Object.assign(stream, patch.$set)
  })
  t.mock.method(ProPresenterRenewalCampaignModel, 'distinct', async () => [7])
  t.mock.method(ProPresenterRenewalCampaignModel, 'findOne', filter => ({ sort: async () =>
    filter.status === 'active' ? { id: 'b'.repeat(24), groupMessageId: 55 } : null }))
  t.mock.method(ProPresenterDeviceModel, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterWaitlistModel, 'updateMany', async () => ({}))
  t.mock.method(auditLogService, 'createLog', async () => {})
  t.mock.method(TeamModel, 'countDocuments', async () => members().length)
  t.mock.method(TeamModel, 'findById', async id => id === team._id ? team : null)
  t.mock.method(TeamModel, 'find', () => Object.assign(members(), { select: () => ({ lean: async () => [] }) }))
  t.mock.method(UserModel, 'find', () => ({ select: () => ({ lean: async () => [] }) }))
  t.mock.method(UserModel, 'findOne', async () => null)
  const listing = () => webFlow(api, admin, { entry: 'streams' })
  const list = await listing()
  const card = await webFlow(api, admin, { token: list.token, action: list.proStreams!.rows[0].index })
  assert.equal(list.proStreams!.rows[0].collecting, true)
  assert.ok(card.buttons.some(b => b.kind === 'collection'))
  assert.ok(!card.buttons.some(b => b.kind === 'renew'))
  const click = (step: typeof card, kind: string, extra = {}) => webFlow(api, admin,
    { token: step.token, action: step.buttons.find(b => b.kind === kind)!.index, ...extra })
  await assert.rejects(click(card, 'toggle'), /Подтверди/)
  assert.equal(update.mock.callCount(), 0)
  const closed = await click(card, 'toggle', { active: false })
  assert.equal(closed.proStream?.active, false)
  assert.equal((await adminGetStream(7))?.status, 'closed')
  await assert.rejects(click(card, 'toggle', { active: false }), { status: 409 })
  const again = await listing()
  assert.equal(again.proStreams!.rows[0].active, false)
  const detail = await webFlow(api, admin, { token: again.token, action: again.proStreams!.rows[0].index })
  const opened = await click(detail, 'toggle', { active: true })
  assert.equal(opened.proStream?.active, true)
  const teams = await click(opened, 'teams')
  await assert.rejects(click(teams, 'addteam', { teamId: 'invalid' }), /Выбери команду/)
  await assert.rejects(click(teams, 'addteam', { teamId: team._id }), { status: 409 })
  const result = await click(teams, 'addteam', { teamId: team._id, previousFlow: 2 })
  assert.equal(result.buttons.filter(b => b.streamRow).length, 1)
  assert.equal((await adminGetTeamsInStream(7)).length, 1)
  const access = { telegramId: 11, role: 'admin' as const, permissions: ['streams.view' as const], bootstrap: false, active: true }
  await assert.rejects(directory(access, new URLSearchParams('kind=streamTeams&q=test')), { status: 403 })
  await assert.rejects(webFlow(api, { ...admin, id: 11 }, { entry: 'streams' }), { status: 403 })
})

test('directory distinguishes web visits, existing sessions and web activity from bot registration', async t => {
  const access = { telegramId: 42, role: 'adminPlus' as const, permissions: ['users.view' as const], bootstrap: false, active: true }
  const users = [1, 2, 3, 4].map(telegramId => ({
    telegramId, reg: 'done', firstWebVisitAt: telegramId === 1 ? new Date() : undefined,
  }))
  t.mock.method(UserModel, 'find', () => ({
    sort() { return this }, skip() { return this }, limit() { return this }, select() { return this }, lean: async () => users,
  }))
  t.mock.method(UserModel, 'countDocuments', async () => users.length)
  t.mock.method(mongoose.model('HubBrowserSession'), 'distinct', async (field, query) => {
    assert.equal(field, 'telegramId')
    assert.deepEqual(query.telegramId.$in, [2, 3, 4])
    assert.ok(query.expiresAt.$gt instanceof Date)
    return [2]
  })
  t.mock.method(UserModel, 'distinct', async (field, query) => {
    assert.equal(field, 'telegramId')
    assert.deepEqual(query.telegramId.$in, [2, 3, 4])
    return [3]
  })
  const payers = await paymentPeople([1, 2, 3, 4])
  assert.deepEqual([...payers.values()].map(p => p.hasWebVisit), [true, true, true, false])
  assert.ok(!('firstWebVisitAt' in payers.get(1)!))
  const result = await directory(access, new URLSearchParams('kind=users'))
  assert.deepEqual(result.items.map(item => 'hasWebVisit' in item && item.hasWebVisit), [true, true, true, false])
})

test('story slides retain order and generate safe inbox copy', async () => {
  const slide = { title: 'Выбери тему', text: 'Открой **Тематику**', scene: 'filter', seconds: 9.6 }
  const content = { order: ['title','message','cover','buttons'], message: [], buttons: [],
    stories: [slide, { ...slide, scene:'video', src:'https://example.org/demo.mp4' }] }
  const result = parsePublication(content)
  assert.deepEqual(result.content.stories, content.stories)
  assert.equal(result.text, 'Открой Тематику')
  for (const stories of [[], Array(13).fill(slide), [{...slide, seconds: 0}], [{...slide, title:' '}],
    [{...slide, scene:'video', src:'javascript:void(0)'}], [{...slide, scene:'photo', src:'data:image/png;base64,abc'}]]) {
    assert.throws(() => parsePublication({...content, stories}))
  }
  assert.throws(() => parsePublication(content, true))
  await assert.rejects(publish(1, {kind:'broadcast',title:'Test',content}), /только в новостях/)
})

test('video slides keep their actual runtime outside the manual timer range', () => {
  const parse = (seconds: number, scene = 'video') => parsePublication({
    order:['title','cover','message','buttons'], buttons:[], message:[],
    stories:[{title:'Видео',text:'',scene,seconds,src:'https://example.org/demo.mp4'}],
  })
  for (const seconds of [1.25, 45.7]) {
    assert.equal(parse(seconds).content.stories?.[0].seconds, seconds)
    assert.throws(() => parse(seconds,'text'))
  }
  for (const seconds of [0,-1,Infinity,NaN]) assert.throws(() => parse(seconds))
})
