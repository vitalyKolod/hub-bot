import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { Api } from 'grammy'

test('support waiting periods, cross-channel quotes and scoped file uploads', async (t) => {
  const port = Number(process.env.HUB_TEST_MONGO_PORT)
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536)
  const db = 'hub_support_' + randomUUID().replaceAll('-', '')
  Object.assign(process.env, {
    HUB_WEB_ORIGIN: 'https://hub.test', ADMIN_IDS: '10101', LOG_GROUP_ID: '0',
    HUB_WEB_ADMINS_ONLY: 'false', SUPPORT_GROUP_ID: '-12', DISABLE_BACKGROUND_JOBS: 'true',
  })
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + db, { serverSelectionTimeoutMS: 3000 })
  t.after(async () => {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  const { SupportTicketModel: Tickets } = await import('../src/models/SupportTicket.js')
  const { SupportMessageModel: Messages } = await import('../src/models/SupportMessage.js')
  const { AdminAccessModel } = await import('../src/models/AdminAccess.js')
  const { UserModel } = await import('../src/models/User.js')
  const { createApiServer } = await import('../src/api/server.js')
  const { saveSupportMessage, remindWaitingSupport, autoCloseInactiveSupportTickets, relayQuotedSupportReply } =
    await import('../src/services/support.service.js')
  const api = new Api('123456:isolated-test')
  const calls: any[] = []
  let seq = 500
  api.config.use(async (_, method, payload) => {
    calls.push({ method, ...payload })
    if (method === 'getUserProfilePhotos') return { ok: true, result: { photos: [] } } as any
    if (method === 'getChat') return { ok: true, result: { type: 'private' } } as any
    return { ok: true, result: { message_id: ++seq } } as any
  })
  await AdminAccessModel.create([
    { telegramId: 10202, role: 'admin', permissions: ['support.reply'] },
    { telegramId: 10303, role: 'consultant' },
    { telegramId: 10404, role: 'admin', permissions: ['support.reply'], active: false },
  ])
  await UserModel.create([10101, 10303, 20202].map(telegramId => ({ telegramId, reg: 'done' })))
  const ticket = await Tickets.create({ userId: 20202, threadId: 88 })
  const started = Date.now()
  const after = (minutes: number) => new Date(started + minutes * 60000)
  await remindWaitingSupport(api, after(14))
  assert.equal(calls.length, 0)
  const question = await saveSupportMessage({
    ticketId: ticket.id, senderType: 'user', source: 'web', senderId: 20202,
    telegramDestinationMessageId: 71, text: 'Question',
  })
  assert.equal(await autoCloseInactiveSupportTickets(api, after(70)), 0)
  await Promise.all([remindWaitingSupport(api, after(16)), remindWaitingSupport(api, after(16))])
  await remindWaitingSupport(api, after(30))
  const reminders = calls.filter(c => c.reply_markup)
  assert.deepEqual(reminders.map(c => c.chat_id).sort(), [10101, 10202, 10303])
  assert.equal(reminders[0].reply_markup.inline_keyboard[0][0].url, 'https://hub.test/admin/support/' + ticket.id)
  const server = createApiServer({ botToken: api.token, allowDevAuth: true, port: 0 }, api)
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
  t.after(() => server.close())
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const post = (uid: number, path: string, body: unknown) =>
    fetch('http://127.0.0.1:' + addr.port + '/api/' + path, {
      method: 'POST', headers: { authorization: 'dev ' + uid },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    })
  const adminPath = 'admin/support/' + ticket.id + '/messages'
  const response = await post(10303, adminPath, { text: 'Answer', replyTo: question.id })
  assert.equal(response.status, 201)
  const answer = (await response.json()).data
  const copies = calls.filter(c => c.method === 'copyMessage')
  assert.equal(copies[0].message_id, 71)
  const target = await Messages.findById(question.id)
  assert.equal(copies[1].reply_parameters.message_id, target?.telegramSourceMessageId)
  const photo = async (path: string) => (await fetch('http://127.0.0.1:' + addr.port + '/api/' + path,
    { headers: { authorization: 'dev 20202' } })).status
  const chat = 'support/conversations/' + ticket.id + '/avatars/'
  assert.equal(await photo(chat + '10303'), 204)
  assert.equal(await photo(chat + '10202'), 404)
  const { TeamModel } = await import('../src/models/Team.js')
  const team = await TeamModel.create({ name: 'Test', ownerId: 10101, members: [{ telegramId: 20202, role: 'member', status: 'active' }] })
  const group = 'teams/' + team.id + '/members/'
  assert.equal(await photo(group + '10101/avatar'), 204)
  assert.equal(await photo(group + '10202/avatar'), 404)
  const saved = await Messages.findById(answer.id)
  assert.equal(saved?.replyTo?.toString(), question.id)
  assert.equal((await Tickets.findById(ticket.id))?.waitingSince, undefined)
  assert.equal(await relayQuotedSupportReply({
    api, chat: { id: 20202, type: 'private' }, from: { id: 20202 }, react: async () => {},
    message: { message_id: 75, text: 'follow-up', reply_to_message: { message_id: saved?.telegramDestinationMessageId } },
  } as any), true)
  assert.equal(calls.filter(c => c.method === 'copyMessage').at(-1).reply_parameters.message_id, saved?.telegramSourceMessageId)
  assert.ok(await Messages.exists({ replyTo: answer.id, senderType: 'user' }))
  await remindWaitingSupport(api, after(20))
  assert.equal(calls.filter(c => c.reply_markup).length, 6)
  const file = { name: 'test.mp4', mime: 'video/mp4', upload: randomUUID(), size: 8388608 }
  for (const i of [1, 2, 0]) {
    const size = (i === 2 ? 2 : 3) * 1024 * 1024
    assert.equal((await post(10101, 'support/uploads/' + file.upload + '/' + i, Buffer.alloc(size))).status, 201)
  }
  assert.equal((await post(20202, 'support/conversations/' + ticket.id + '/messages', { file })).status, 422)
  assert.equal((await post(10101, adminPath, { file })).status, 201)
  assert.ok(calls.some(c => c.method === 'sendVideo'))
  assert.equal(await autoCloseInactiveSupportTickets(api, after(58)), 0)
  assert.equal(await autoCloseInactiveSupportTickets(api, after(65)), 1)
})
