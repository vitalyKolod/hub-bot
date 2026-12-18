import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'

test('CRM sections, saved menus and developer logs respect the current role on every request', async t => {
  const port = Number(process.env.HUB_TEST_MONGO_PORT)
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536)
  const db = 'hub_roles_' + randomUUID().replaceAll('-', '')
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + db)
  t.after(async () => {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  const developer = 1364109602, manager = 10101, specialist = 20202
  Object.assign(process.env, { ADMIN_IDS: [manager, developer].join(','), LOG_GROUP_ID: '0' })
  const { UserModel } = await import('../src/models/User.js')
  const { upsertAdminAccess, setAdminPermission } = await import('../src/services/adminAccess.service.js')
  const { createApiServer } = await import('../src/api/server.js')
  await UserModel.create([developer, manager, specialist].map(telegramId => ({ telegramId, reg: 'done' })))
  const server = createApiServer({ botToken: '123456:test', allowDevAuth: true, port: 0 })
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const request = (uid: number, path: string, body?: unknown) =>
    fetch('http://127.0.0.1:' + address.port + '/api/' + path, {
      method: body ? 'POST' : 'GET', body: JSON.stringify(body),
      headers: { authorization: 'dev ' + uid, 'content-type': 'application/json' },
    })
  for (const id of [developer, manager]) {
    const me = (await (await request(id, 'me')).json()).data
    assert.equal(me.canReadLogs, id === developer)
    assert.equal(me.crmRole.label, id === developer ? 'Разработчик' : 'Суперадмин')
    assert.deepEqual(me.roleGuide.map((r: { label: string }) => r.label),
      ['Разработчик', 'Суперадмин', 'Админ+', 'Админ', 'Я360', 'Загрузка', 'Ментор', 'Консультант'])
    assert.equal((await request(id, 'admin/directory?kind=logs')).status, id === developer ? 200 : 403)
  }
  const input = { actorId: manager, telegramId: specialist }
  await assert.rejects(upsertAdminAccess({ ...input, telegramId: developer, role: 'consultant' }), /Недостаточно/)
  await upsertAdminAccess({ ...input, role: 'consultant' })
  const consultant = (await (await request(specialist, 'me')).json()).data
  assert.equal(consultant.roleGuide, undefined)
  assert.equal(consultant.crmRole.label, 'Консультант')
  assert.deepEqual(consultant.permissions, ['support.view', 'support.manage', 'support.reply'])
  assert.equal((await request(specialist, 'admin/support')).status, 200)
  await assert.rejects(upsertAdminAccess({ ...input, actorId: specialist, telegramId: 30303, role: 'admin' }), /Недостаточно/)
  // A missing ticket reaches the status handler (409) only with section access.
  const checkStatusAccess = async (enabled: boolean) => {
    for (const action of ['close', 'reopen'])
      assert.equal((await request(specialist, 'admin/support/507f1f77bcf86cd799439011/' + action, {})).status, enabled ? 409 : 403)
  }
  await checkStatusAccess(true)
  await upsertAdminAccess({ ...input, role: 'mentor' })
  for (const path of ['overview', 'analytics', 'directory?kind=logs', 'review', 'payments', 'support', 'audience'])
    assert.equal((await request(specialist, 'admin/' + path)).status, 403, path)
  const rows = [{ path: '/admin/lessons', label: 'Мои уроки' }]
  assert.equal((await request(specialist, 'admin/sidebar', { rows })).status, 200)
  const save = () => request(specialist, 'admin/shortcuts', { shortcuts: ['/admin/support'] })
  assert.equal((await save()).status, 422)
  for (const enabled of [true, false]) {
    await setAdminPermission({ ...input, permission: 'support.reply', enabled })
    await checkStatusAccess(enabled)
    assert.equal((await save()).status, enabled ? 200 : 422)
    const me = (await (await request(specialist, 'me')).json()).data
    assert.deepEqual(me.crmRole.extra, enabled ? ['Обращения'] : [])
    assert.deepEqual(me.crmSidebar, rows)
    assert.equal(me.permissions.includes('support.view'), enabled)
  }
})
