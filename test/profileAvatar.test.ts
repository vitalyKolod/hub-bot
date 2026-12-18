import assert from 'node:assert/strict'
import test from 'node:test'
import { Api } from 'grammy'
import { createApiServer } from '../src/api/server.js'
import { UserModel } from '../src/models/User.js'

test('only the current user’s Telegram photo is returned, with no public URL or cache', async (t) => {
  const telegram = new Api('123456:isolated-test')
  t.mock.method(UserModel, 'findOne', async () => ({ reg: 'done' }))
  t.mock.method(telegram, 'getChat', async (uid: number) => ({
    type: 'private', photo: uid === 30303 ? { small_file_id: 'small' } : undefined,
  }))
  const photos = t.mock.method(telegram, 'getUserProfilePhotos', async (uid: number, options: unknown) => {
    assert.deepEqual(options, { limit: 1 })
    return { photos: uid === 10101 ? [[{ file_id: 'small' }, { file_id: 'large' }]] : [] }
  })
  t.mock.method(telegram, 'getFile', async (id: string) => {
    assert.equal(id, 'small')
    return { file_path: 'photos/profile.bin' }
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
  const developer = new URL('/api/developer/avatar?uid=10101', url)
  assert.equal((await request(developer)).status, 401)
  assert.equal(photos.mock.callCount(), 0)
  assert.equal((await request(developer, { headers: { authorization: 'dev 20202' } })).status, 204)
  assert.equal(photos.mock.calls[0]?.arguments[0], 1364109602)
  const hidden = await request(url + '?uid=10101', { headers: { authorization: 'dev 20202' } })
  assert.equal(hidden.status, 204)
  assert.equal((await request(url, { headers: { authorization: 'dev 30303' } })).status, 200)
  const response = await request(url, { headers: { authorization: 'dev 10101' } })
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'private, no-store')
  assert.equal(response.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes)
})

test('directory photos require users.view and an existing HUB user', async (t) => {
  process.env.ADMIN_IDS = '10101'
  const telegram = new Api('123456:isolated-test')
  t.mock.method(UserModel, 'findOne', async () => ({ reg: 'done' }))
  t.mock.method(UserModel, 'exists', async ({ telegramId }) => telegramId === 30303)
  t.mock.method(telegram, 'getChat', async () => ({ type: 'private' }))
  const photos = t.mock.method(telegram, 'getUserProfilePhotos', async () => ({ photos: [] }))
  const server = createApiServer({ botToken: telegram.token, allowDevAuth: true, port: 0 }, telegram)
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const get = (viewer: number, target: number) =>
    fetch('http://127.0.0.1:' + address.port + '/api/admin/users/' + target + '/avatar',
      { headers: { authorization: 'dev ' + viewer } })
  assert.equal((await get(20202, 30303)).status, 403)
  assert.equal((await get(10101, 40404)).status, 404)
  assert.equal(photos.mock.callCount(), 0)
  assert.equal((await get(10101, 30303)).status, 204)
  assert.equal(photos.mock.calls[0]?.arguments[0], 30303)
})
