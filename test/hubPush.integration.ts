import { test } from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { randomBytes, randomUUID } from 'node:crypto'
import https from 'node:https'
import mongoose from 'mongoose'
import { generateVAPIDKeys } from 'web-push'

test('personal notifications register, target only the owner, deduplicate and remove expired devices', { timeout: 10000 }, async t => {
  const port = Number(process.env.HUB_TEST_MONGO_PORT)
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536)
  const keys = generateVAPIDKeys()
  Object.assign(process.env, { VAPID_SUBJECT: 'https://hub.test', VAPID_PUBLIC_KEY: keys.publicKey, VAPID_PRIVATE_KEY: keys.privateKey })
  const { registerDevice, notifyDevices } = await import('../src/services/webPush.js')
  const { personalNotice, HubNotice } = await import('../src/services/hubNotice.js')
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/hub_push_' + randomUUID().replaceAll('-', ''))
  t.after(async () => { await mongoose.connection.dropDatabase(); await mongoose.disconnect() })

  const sent = new EventEmitter()
  const paths: string[] = []
  let statusCode = 201
  t.mock.method(https, 'request', (options, callback) => {
    const response = Object.assign(new EventEmitter(), { statusCode, headers: {} })
    return Object.assign(new EventEmitter(), {
      write(body: Buffer) { assert.ok(body.length > 0) },
      end() {
        assert.ok(options.headers.Authorization)
        paths.push(options.path)
        callback(response)
        response.emit('end')
        sent.emit('delivery')
      },
    })
  })
  const device = (id: number) => ({
    endpoint: 'https://fcm.googleapis.com/fcm/send/test-' + id,
    keys: { auth: randomBytes(16).toString('base64url'), p256dh: generateVAPIDKeys().publicKey },
  })
  const alternate = { ...device(1), endpoint: 'https://jmt17.google.com/fcm/send/test-1' }
  assert.equal(await registerDevice(1, { ...alternate, endpoint: 'https://jmt17.google.com.example.org/test' }), false)
  assert.equal(await registerDevice(1, alternate), true)
  assert.equal(await registerDevice(2, device(2)), true)
  const delivered = once(sent, 'delivery')
  for (let i = 0; i < 2; i++) await personalNotice('pack:42', [1, 1], 'Пак готов', 'Пак', '/library?pack=42')
  await delivered
  assert.equal(await HubNotice.countDocuments(), 1)
  assert.deepEqual(paths, ['/fcm/send/test-1'])
  // The same person can write from the cabinet and receive the CRM alert.
  process.env.ADMIN_IDS = '1'
  const { saveSupportMessage } = await import('../src/services/support.service.js')
  const { SupportTicketModel } = await import('../src/models/SupportTicket.js')
  const ticket = await SupportTicketModel.create({ userId: 1, threadId: 123 })
  const incoming = once(sent, 'delivery')
  await saveSupportMessage({ ticketId: ticket.id, senderType: 'user', senderId: 1, source: 'web', text: 'Вопрос' })
  await incoming
  const reply = once(sent, 'delivery')
  await saveSupportMessage({ ticketId: ticket.id, senderType: 'admin', senderId: 2, source: 'web', text: 'Ответ' })
  await reply
  assert.deepEqual(paths.splice(1), ['/fcm/send/test-1', '/fcm/send/test-1'])
  statusCode = 410
  await notifyDevices(1, 'Тест', '/')
  await notifyDevices(1, 'Тест', '/')
  assert.equal(paths.length, 2)
  assert.equal(await registerDevice(2, { endpoint: device(2).endpoint, remove: true }), true)
  await notifyDevices(2, 'Тест', '/')
  assert.equal(paths.length, 2)
})
