import assert from 'node:assert/strict'
import test from 'node:test'
import { Api } from 'grammy'
import { createApiServer } from '../src/api/server.js'
import { PaymentModel } from '../src/models/Payment.js'
import { UserModel } from '../src/models/User.js'

test('only payment admins can download receipts, with the type taken from the file bytes', async (t) => {
  process.env.ADMIN_IDS = '10101'
  const telegram = new Api('123456:isolated-test')
  const reference = '507f1f77bcf86cd799439011'
  const files = [
    ['documents/file.bin', '%PDF-1.7\n', 'application/pdf'],
    ['photos/file', '\xff\xd8\xff\xe0', 'image/jpeg'],
    ['documents/file.jpg', '\x89PNG\r\n\x1a\n', 'image/png'],
    ['documents/file.dat', 'RIFF\x12\0\0\0WEBPVP8 ', 'image/webp'],
    ['documents/file.pdf', 'RIFF\x12\0\0\0WAVE', 'application/octet-stream'],
  ] as const
  let current: (typeof files)[number] = files[0]
  t.mock.method(UserModel, 'findOne', async () => ({ reg: 'done' }))
  const payment = t.mock.method(PaymentModel, 'findById', async () => ({
    receipt: { telegramFileId: 'private-file' },
  }))
  t.mock.method(telegram, 'getFile', async (id: string) => {
    assert.equal(id, 'private-file')
    return { file_path: current[0] }
  })
  const request = globalThis.fetch
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.ok(url.endsWith('/' + current[0]))
    return new Response(Buffer.from(current[1], 'latin1'), {
      headers: { 'content-type': 'application/octet-stream' },
    })
  })
  const server = createApiServer({ botToken: telegram.token, allowDevAuth: true, port: 0 }, telegram)
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const url = `http://127.0.0.1:${address.port}/api/admin/payments/${reference}/receipt`
  const get = (user: number) => request(url, { headers: { authorization: 'dev ' + user } })
  assert.equal((await get(20202)).status, 403)
  assert.equal(payment.mock.callCount(), 0)
  for (current of files) {
    const response = await get(10101)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-type'), current[2], current[0])
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), Buffer.from(current[1], 'latin1'))
  }
})
