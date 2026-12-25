import mongoose from 'mongoose'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createApiServer } from '../src/api/server.js'
import { UserModel } from '../src/models/User.js'

test('shortcuts and feedback belong to the authenticated user, totals require admin access', async t => {
  process.env.ADMIN_IDS = '10101'
  t.mock.method(mongoose.model('LibrarySettings'), 'exists', async () => null)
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
  for (const shortcuts of [['/admin'], ['/cart'], ['/teams', '/teams'], ['/library', '/support', '/guide', '/learning']])
    assert.equal((await request('me/shortcuts', { shortcuts })).status, 422)
  for (const shortcuts of [['/library', '/teams', '/support'], ['/subscriptions'], ['/forum'], []]) {
    assert.equal((await request('me/shortcuts', { shortcuts, telegramId: 10101 })).status, 200)
    assert.deepEqual((await read()).shortcuts, shortcuts)
  }
  assert.ok(users.get(20202)?.firstWebVisitAt)
  assert.equal(users.get(10101)?.firstWebVisitAt, undefined)
  assert.equal(users.get(10101)?.shortcuts, undefined)
  assert.equal((await request('admin/shortcuts', { shortcuts: [] })).status, 403)
  const adminMenu = (shortcuts: unknown) => request('admin/shortcuts', { shortcuts, telegramId: 20202 }, 10101)
  for (const invalid of [['/catalog'], ['/admin'], [false], ['/admin/users', '/admin/users'],
    ['/admin/users', '/admin/teams', '/admin/support', '/admin/logs']])
    assert.equal((await adminMenu(invalid)).status, 422)
  await request('me/shortcuts', { shortcuts: ['/catalog'] }, 10101)
  for (const shortcuts of [['/admin/yandex', '/admin/support', '/admin/teams'], []]) {
    assert.equal((await adminMenu(shortcuts)).status, 200)
    const admin = (await (await request('me', undefined, 10101)).json()).data
    assert.deepEqual(admin.crmShortcuts, shortcuts)
    assert.deepEqual(admin.shortcuts, ['/catalog'])
    assert.equal(users.get(20202)?.crmShortcuts, undefined)
  }
  const cabinet = ['/', '/teams', '/subscriptions', '/news', '/forum', '/library', '/catalog', '/payments', '/support', '/guide', '/learning', 'community']
  const crm = ['/admin/users', '/admin', '/admin/teams', '/admin/subscriptions', '/admin/payments',
    '/admin/streams', '/admin/requests', '/admin/yandex', '/admin/review', '/admin/support', '/admin/library', '/admin/news', '/admin/lessons']
  assert.equal((await adminMenu(['/admin/logs'])).status, 422)
  assert.equal((await request('admin/directory?kind=logs', undefined, 10101)).status, 403)
  const rows = (paths: string[]) => [{ path: '', label: 'Работа' }, ...paths.map(path => ({ path, label: 'Раздел ' + path }))]
  assert.equal((await request('admin/sidebar', { rows: rows(crm) })).status, 403)
  for (const invalid of [rows([...crm, '/admin/logs']), rows(cabinet), rows(crm.slice(1)), rows([...crm, '/admin']), rows(['', ...crm]),
    rows([...crm, '']), [{ path: '', label: ' ' }, ...rows(crm).slice(1)]])
    assert.equal((await request('admin/sidebar', { rows: invalid }, 10101)).status, 422)
  const updatedCrm = [...crm, '/admin/guide']
  assert.equal((await request('admin/sidebar', { rows: rows(updatedCrm) }, 10101)).status, 200)
  assert.deepEqual((await (await request('me', undefined, 10101)).json()).data.crmSidebar, rows(updatedCrm))
  assert.equal((await request('admin/sidebar', { rows: rows(crm), telegramId: 20202 }, 10101)).status, 200)
  assert.equal((await request('me/sidebar', { rows: rows(cabinet) }, 10101)).status, 200)
  assert.equal((await adminMenu(['/admin/users'])).status, 200)
  const saved = (await (await request('me', undefined, 10101)).json()).data
  assert.deepEqual(saved.crmSidebar, rows(crm))
  assert.deepEqual(saved.sidebar, rows(cabinet))
  for (const [prefix, paths, key] of [['me', cabinet, 'sidebar'], ['admin', crm, 'crmSidebar']] as const) {
    const hide = rows(paths).map(row => row.path === paths[1] ? { ...row, hidden: true } : row)
    const save = (items: unknown) => request(prefix + '/sidebar', { rows: items }, 10101)
    assert.equal((await save(hide)).status, 200)
    const load = async () => (await (await request('me', undefined, 10101)).json()).data[key]
    assert.deepEqual(await load(), hide)
    assert.equal((await save([{ ...hide[0], hidden: true }, ...hide.slice(1)])).status, 422)
    assert.equal((await save(rows(paths))).status, 200)
    assert.deepEqual(await load(), rows(paths))
  }
  assert.deepEqual(saved.shortcuts, ['/catalog'])
  assert.deepEqual(saved.crmShortcuts, ['/admin/users'])
  assert.equal(users.get(20202)?.crmSidebar, undefined)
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
