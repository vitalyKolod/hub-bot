import assert from 'node:assert/strict'
import test from 'node:test'
import { Api } from 'grammy'
import { createApiServer } from '../src/api/server.js'
import { UserModel } from '../src/models/User.js'

test('only the current user’s Telegram photo is returned, with no public URL or cache', async (t) => {
  const telegram = new Api('123456:isolated-test')
  t.mock.method(UserModel, 'findOne', async () => ({ reg: 'done' }))
  const photos = t.mock.method(telegram, 'getUserProfilePhotos', async (uid: number, options: unknown) => {
    assert.deepEqual(options, { limit: 1 })
    return { photos: uid === 10101 ? [[{ file_id: 'small' }, { file_id: 'large' }]] : [] }
  })
  t.mock.method(telegram, 'getFile', async (id: string) => {
    assert.equal(id, 'small')
    return { file_path: 'photos/profile.jpg' }
  })
  const request = globalThis.fetch
  const bytes = Buffer.from([255, 216, 255, 224])
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes))
  const server = createApiServer({ botToken: telegram.token, allowDevAuth: true, port: 0 }, telegram)
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const url = 'http://127.0.0.1:' + address.port + '/api/me/avatar'
  assert.equal((await request(url)).status, 401)
  assert.equal(photos.mock.callCount(), 0)
  const hidden = await request(url + '?uid=10101', { headers: { authorization: 'dev 20202' } })
  assert.equal(hidden.status, 204)
  const response = await request(url, { headers: { authorization: 'dev 10101' } })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal(response.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
})
