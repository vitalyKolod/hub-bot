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
  assert.deepEqual(rolePermissions('consultant', ADMIN_PERMISSIONS), ['support.view', 'support.reply'])
  assert.deepEqual(rolePermissions('mentor'), ['tutorials.view', 'tutorials.edit'])
  assert.deepEqual(rolePermissions('volunteer'), ['library.manage'])
  assert.deepEqual(rolePermissions('yandex'), ['yandex.manage'])
  const mentor = rolePermissions('mentor', ADMIN_PERMISSIONS)
  assert.deepEqual(mentor, ['support.view', 'support.reply', 'tutorials.view', 'tutorials.edit'])
  const volunteer = rolePermissions('volunteer', ADMIN_PERMISSIONS)
  assert.deepEqual(new Set(volunteer), new Set([...mentor, 'library.manage']))
  assert.deepEqual(new Set(rolePermissions('yandex', ADMIN_PERMISSIONS)), new Set([...volunteer, 'yandex.manage']))
})

test('tier permissions ignore legacy grants and logs are personal', async () => {
  const admin = rolePermissions('admin', ADMIN_PERMISSIONS)
  const plus = rolePermissions('adminPlus', ADMIN_PERMISSIONS)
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
