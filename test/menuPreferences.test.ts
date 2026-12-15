import assert from 'node:assert/strict'
import test from 'node:test'
import { createApiServer } from '../src/api/server.js'
import { UserModel } from '../src/models/User.js'

test('shortcuts and feedback belong to the authenticated user, totals require admin access', async t => {
  process.env.ADMIN_IDS = '10101'
  const users = new Map([10101, 20202].map(id => [id, new UserModel({ telegramId: id, reg: 'done' })]))
  t.mock.method(UserModel, 'findOne', async ({ telegramId }) => users.get(telegramId))
  t.mock.method(UserModel, 'updateOne', async ({ telegramId }, { $set }) => {
    users.get(telegramId)!.set($set)
    return { matchedCount: 1 }
  })
  const totals = t.mock.method(UserModel, 'aggregate', async () => [{ libraryNo: 1 }])
  const server = createApiServer({ botToken: '123456:test', allowDevAuth: true, port: 0 })
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const request = (path: string, body?: unknown, uid = 20202) =>
    fetch('http://127.0.0.1:' + address.port + '/api/' + path, {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body),
      headers: { authorization: 'dev ' + uid, 'content-type': 'application/json' },
    })
  const read = async () => (await (await request('me')).json()).data
  for (const shortcuts of [['/admin'], ['/teams', '/teams'], ['/library', '/support', '/guide', '/learning']])
    assert.equal((await request('me/shortcuts', { shortcuts })).status, 422)
  for (const shortcuts of [['/library', '/teams', '/support'], []]) {
    assert.equal((await request('me/shortcuts', { shortcuts, telegramId: 10101 })).status, 200)
    assert.deepEqual((await read()).shortcuts, shortcuts)
  }
  assert.equal(users.get(10101)?.shortcuts, undefined)
  assert.equal((await request('me/vote', { feature: 'x', vote: false })).status, 422)
  for (const vote of [true, true, false]) {
    assert.equal((await request('me/vote', { feature: 'library', vote })).status, 200)
    assert.equal((await read()).featureVotes.library, vote)
  }
  assert.equal((await request('admin/feature-votes')).status, 403)
  assert.equal(totals.mock.callCount(), 0)
  assert.equal((await request('admin/feature-votes', undefined, 10101)).status, 200)
  assert.equal(totals.mock.callCount(), 1)
})
