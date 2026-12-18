import assert from 'node:assert/strict'
import test from 'node:test'

process.env.ADMIN_IDS = '9001'

const {
  rolePermissions, canReadLogs, setAdminPermission, ADMIN_PERMISSIONS, applyAdminPermissionChange, getAdminAccess,
  hasAdminPermission, isAdmin, isSuperAdmin,
} = await import('../src/services/adminAccess.service.js')
const { ADMIN_PERMISSION_META, ADMIN_ROLE_META } = await import('../src/constants/admin-access.js')

test('bootstrap env admin resolves as SUPERADMIN with every permission', async () => {
  const access = await getAdminAccess(9001)
  assert.equal(access?.role, 'superadmin')
  assert.equal(await isSuperAdmin(9001), true)
  assert.equal(await isAdmin(9001), true)
  assert.equal(await hasAdminPermission(9001, 'requests.edit'), true)
})

test('ordinary user has no admin access while database is disconnected', async () => {
  assert.equal(await isAdmin(123456), false)
  assert.equal(await hasAdminPermission(123456, 'requests.view'), false)
})

test('mutation permission automatically enables its view dependency', () => {
  assert.deepEqual(applyAdminPermissionChange([], 'teams.edit', true), ['teams.view', 'teams.edit'])
})

test('disabling view also disables dependent mutation permission', () => {
  assert.deepEqual(applyAdminPermissionChange(['teams.view', 'teams.edit'], 'teams.view', false), [])
})

test('every permission has a Russian UI mapping', () => {
  for (const permission of ADMIN_PERMISSIONS) {
    assert.ok(ADMIN_PERMISSION_META[permission].label)
    assert.ok(ADMIN_PERMISSION_META[permission].shortLabel)
  }
})

test('all admin roles have label, custom emoji and fallback emoji', () => {
  for (const role of Object.keys(ADMIN_ROLE_META) as (keyof typeof ADMIN_ROLE_META)[]) {
    assert.ok(ADMIN_ROLE_META[role].label)
    assert.match(ADMIN_ROLE_META[role].addTitle, /^ДОБАВЛЕНИЕ /)
    assert.match(ADMIN_ROLE_META[role].confirmTitle, /^ДОБАВИТЬ .+\?$/)
    assert.match(ADMIN_ROLE_META[role].customEmojiId, /^\d+$/)
    assert.ok(ADMIN_ROLE_META[role].fallbackEmoji)
  }
})

test('specialist permissions are limited to their base and optional sections', () => {
  assert.deepEqual(rolePermissions('consultant', ADMIN_PERMISSIONS), ['support.view', 'support.manage', 'support.reply'])
  assert.deepEqual(rolePermissions('mentor'), ['tutorials.view', 'tutorials.edit'])
  assert.deepEqual(rolePermissions('volunteer'), ['library.manage'])
  assert.deepEqual(rolePermissions('yandex'), ['yandex.manage', 'users.view'])
  const mentor = rolePermissions('mentor', ADMIN_PERMISSIONS)
  assert.deepEqual(mentor, ['support.view', 'support.manage', 'support.reply', 'tutorials.view', 'tutorials.edit'])
  const volunteer = rolePermissions('volunteer', ADMIN_PERMISSIONS)
  assert.deepEqual(new Set(volunteer), new Set([...mentor, 'library.manage']))
  assert.deepEqual(new Set(rolePermissions('yandex', ADMIN_PERMISSIONS)), new Set([...volunteer, 'yandex.manage', 'users.view']))
})

test('ticket status follows support access without granting profile or team editing', () => {
  for (const role of Object.keys(ADMIN_ROLE_META) as (keyof typeof ADMIN_ROLE_META)[]) {
    const initial = rolePermissions(role)
    for (const permissions of [initial, rolePermissions(role, ['support.reply'])]) {
      assert.equal(permissions.includes('support.manage'), permissions.includes('support.view'), role)
      for (const edit of ['users.edit', 'teams.edit'] as const)
        assert.equal(permissions.includes(edit), initial.includes(edit), role)
    }
  }
})

test('tier permissions ignore legacy grants and logs are personal', async () => {
  const admin = rolePermissions('admin', ADMIN_PERMISSIONS)
  const plus = rolePermissions('adminPlus', ADMIN_PERMISSIONS)
  assert.ok(admin.includes('streams.assign') && !admin.includes('streams.edit'))
  assert.ok(plus.includes('streams.edit'))
  assert.equal(admin.includes('broadcasts.send'), false)
  assert.equal(admin.includes('users.view'), false)
  assert.equal(plus.includes('broadcasts.send'), true)
  assert.equal(plus.includes('teams.edit'), true)
  for (const key of ['review.manage', 'overview.view', 'payments.view', 'subscriptions.view', 'admins.manage'] as const) {
    assert.equal(plus.includes(key), false)
    assert.equal(rolePermissions('superadmin').includes(key), true)
  }
  const access = (await getAdminAccess(9001))!
  assert.equal(canReadLogs(access), false)
  assert.equal(canReadLogs({ ...access, telegramId: 1364109602 }), true)
  assert.equal(canReadLogs({ ...access, telegramId: 1364109602, active: false }), false)
})

test('only superadmin can switch optional sections on and off', async t => {
  const { AdminAccessModel } = await import('../src/models/AdminAccess.js')
  const { auditLogService } = await import('../src/services/auditLog.service.js')
  const record = { role: 'mentor', permissions: [] as string[] }
  t.mock.method(AdminAccessModel, 'findOne', () => ({ lean: async () => record }))
  t.mock.method(AdminAccessModel, 'findOneAndUpdate', async (_, update) => {
    record.permissions = update.$addToSet ? [update.$addToSet.permissions] : []
    return record
  })
  t.mock.method(auditLogService, 'createLog', async () => {})
  const change = { actorId: 9001, telegramId: 21, permission: 'support.reply' as const, enabled: true }
  await assert.rejects(setAdminPermission({ ...change, actorId: 21 }), /Недостаточно/)
  await assert.rejects(setAdminPermission({ ...change, permission: 'library.manage' }), /Недостаточно/)
  await setAdminPermission(change)
  assert.ok(rolePermissions('mentor', record.permissions).includes('support.view'))
  await setAdminPermission({ ...change, enabled: false })
  assert.deepEqual(rolePermissions('mentor', record.permissions), rolePermissions('mentor'))
})

test('only the developer can override a system superadmin in CRM', async t => {
  const { AdminAccessModel } = await import('../src/models/AdminAccess.js')
  const { auditLogService } = await import('../src/services/auditLog.service.js')
  const { upsertAdminAccess, disableAdminAccess } = await import('../src/services/adminAccess.service.js')
  const developer = 1364109602
  const previous = process.env.ADMIN_IDS
  process.env.ADMIN_IDS = '9001,9002,' + developer
  Object.defineProperty(AdminAccessModel.db, 'readyState', { value: 1, configurable: true })
  t.after(() => {
    process.env.ADMIN_IDS = previous
    Reflect.deleteProperty(AdminAccessModel.db, 'readyState')
  })
  const record = { active: true, role: 'mentor', permissions: [] }
  t.mock.method(AdminAccessModel, 'findOne', () => ({ lean: async () => record }))
  t.mock.method(AdminAccessModel, 'findOneAndUpdate', async (_, patch) => Object.assign(record, patch.$set))
  t.mock.method(auditLogService, 'createLog', async () => ({}))
  const change = { telegramId: 9001, role: 'admin' as const }
  assert.equal(await isSuperAdmin(9001), true)
  await assert.rejects(upsertAdminAccess({ ...change, actorId: 9002 }))
  await assert.rejects(disableAdminAccess(developer, 9002))
  await upsertAdminAccess({ ...change, actorId: developer })
  assert.equal((await getAdminAccess(9001))?.role, 'admin')
  await disableAdminAccess(9001, developer)
  assert.equal(await getAdminAccess(9001), null)
})
