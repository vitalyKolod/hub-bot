import { ADMIN_ROLE_META, ADMIN_PERMISSION_META, type AdminPermissionKey, type AdminRole } from '../constants/admin-access.js'
import { AdminAccessModel } from '../models/AdminAccess.js'
import { auditLogService } from './auditLog.service.js'

export const ADMIN_PERMISSIONS = Object.keys(ADMIN_PERMISSION_META) as AdminPermissionKey[]
export type AdminPermission = AdminPermissionKey
const support = ['support.view', 'support.reply', 'support.manage'] as const
const lessons = ['tutorials.view', 'tutorials.edit'] as const
const admin = ['requests.view', 'requests.edit', 'streams.view', 'streams.assign', 'yandex.manage',
  'library.manage', ...lessons, ...support] as const
const base: Record<AdminRole, readonly AdminPermission[]> = {
  superadmin: ADMIN_PERMISSIONS,
  adminPlus: [...admin, 'streams.edit', 'users.view', 'users.edit', 'teams.view', 'teams.edit', 'broadcasts.send'],
  admin, consultant: support, mentor: lessons, volunteer: ['library.manage'], yandex: ['yandex.manage', 'users.view'],
}
export const optionalSections: Partial<Record<AdminRole, AdminPermission[]>> = {
  mentor: ['support.reply'],
  volunteer: ['support.reply', 'tutorials.edit'],
  yandex: ['support.reply', 'tutorials.edit', 'library.manage'],
}

export function rolePermissions(role: AdminRole, selected: readonly string[] = []) {
  const extras = optionalSections[role]?.filter(key => selected.includes(key)) ?? []
  const permissions = [...base[role], ...extras]
  if (extras.includes('support.reply')) permissions.push(...support)
  return normalizeAdminPermissions(permissions)
}

// The developer is a protected identity, never an assignable CRM role.
export const developerId = 1364109602
export function canReadLogs(access?: ResolvedAdminAccess | null) {
  return access?.active === true && access.telegramId === developerId
}

const descriptions: Record<AdminRole, string> = {
  superadmin: 'Все разделы CRM, включая обзор, проверки, финансы и подписки. Назначает роли и настраивает доступ.',
  adminPlus: 'Все возможности админа, управление пользователями и командами, редактор новостей и рассылки.',
  admin: 'Заявки, добавление команд в потоки и работа с устройствами ProPresenter, Яндекс 360, контент, уроки и обращения.',
  yandex: 'Просматривает пользователей и управляет потоками, участниками и заявками Яндекс 360.',
  volunteer: 'Загружает и редактирует материалы в библиотеке контента.',
  mentor: 'Создаёт и редактирует темы и уроки.',
  consultant: 'Отвечает на обращения, завершает и возобновляет их. В обращении видит профиль и команды клиента без права редактирования.',
}
export const sectionLabels: Partial<Record<AdminPermission, string>> = {
  'support.reply': 'Обращения', 'tutorials.edit': 'Уроки', 'library.manage': 'Контент',
}
const developer = { label: 'Разработчик', description: 'Все возможности суперадмина и доступ к логам.', extra: [] as string[] }

export function describeRole(role: AdminRole, telegramId?: number, permissions?: readonly string[]) {
  if (telegramId === developerId) return developer
  const extra = (optionalSections[role] ?? [])
    .filter(key => !permissions || permissions.includes(key))
    .map(key => sectionLabels[key]!)
  return { label: ADMIN_ROLE_META[role].label, description: descriptions[role], extra }
}

export const roleGuide = [developer, ...Object.keys(ADMIN_ROLE_META).map(role => describeRole(role as AdminRole))]

export const ADMIN_PERMISSION_DEPENDENCIES: Partial<Record<AdminPermission, AdminPermission>> = {
  'users.edit': 'users.view', 'teams.edit': 'teams.view', 'subscriptions.edit': 'subscriptions.view',
  'payments.manage': 'payments.view', 'streams.edit': 'streams.view', 'requests.edit': 'requests.view',
  'support.close': 'support.view', 'streams.assign': 'streams.view',
  'support.manage': 'support.view', 'support.reply': 'support.view', 'admins.manage': 'admins.view',
  'tutorials.edit': 'tutorials.view',
}
export type ResolvedAdminAccess = { telegramId: number; role: AdminRole; permissions: AdminPermission[]; bootstrap: boolean; active: boolean }

function bootstrapAdminIds() {
  const ids = (process.env.ADMIN_IDS || '').split(',').map(Number).filter(id => Number.isSafeInteger(id) && id > 0)
  return [...new Set(ids)]
}
export function normalizeAdminPermissions(values: readonly string[]) {
  const normalized = new Set(values.filter((value): value is AdminPermission => value in ADMIN_PERMISSION_META))
  for (const permission of [...normalized]) {
    const dependency = ADMIN_PERMISSION_DEPENDENCIES[permission]
    if (dependency) normalized.add(dependency)
  }
  return ADMIN_PERMISSIONS.filter((permission) => normalized.has(permission))
}
export function applyAdminPermissionChange(current: readonly string[], permission: AdminPermission, enabled: boolean) {
  const next = new Set(normalizeAdminPermissions(current))
  if (enabled) {
    next.add(permission)
    const dependency = ADMIN_PERMISSION_DEPENDENCIES[permission]
    if (dependency) next.add(dependency)
  } else {
    next.delete(permission)
    for (const [mutation, view] of Object.entries(ADMIN_PERMISSION_DEPENDENCIES)) {
      if (view === permission) next.delete(mutation as AdminPermission)
    }
  }
  return ADMIN_PERMISSIONS.filter((item) => next.has(item))
}

export async function getAdminAccess(telegramId: number): Promise<ResolvedAdminAccess | null> {
  const system = bootstrapAdminIds().includes(telegramId)
  const record = AdminAccessModel.db.readyState === 1 && (!system || telegramId !== developerId)
    ? await AdminAccessModel.findOne(system ? { telegramId } : { telegramId, active: true }).lean() : null
  if (system && !record?.developerOverride)
    return { telegramId, role: 'superadmin', permissions: [...ADMIN_PERMISSIONS], bootstrap: true, active: true }
  if (!record || record.removed || record.active === false) return null
  const role = telegramId === developerId ? 'superadmin' : record.role as AdminRole
  return { telegramId, role, bootstrap: false, active: true, permissions: rolePermissions(role, record.permissions) }
}
export async function isSuperAdmin(telegramId: number) { return (await getAdminAccess(telegramId))?.role === 'superadmin' }
export async function isAdmin(telegramId: number) { return Boolean(await getAdminAccess(telegramId)) }
export async function hasAdminPermission(telegramId: number, permission: AdminPermission) {
  const access = await getAdminAccess(telegramId)
  return access?.role === 'superadmin' || Boolean(access?.permissions.includes(permission))
}
export class AdminPermissionError extends Error { constructor() { super('Недостаточно прав для выполнения этого действия.') } }
export async function requireAdminPermission(telegramId: number, permission: AdminPermission) {
  if (!(await hasAdminPermission(telegramId, permission))) throw new AdminPermissionError()
}
export async function listAdminAccess() {
  const records = await AdminAccessModel.find().sort({ createdAt: 1 })
  const system = bootstrapAdminIds().filter(id =>
    id === developerId || !records.some(record => record.telegramId === id && record.developerOverride))
  return [
    ...system.map(telegramId => ({
      telegramId, role: 'superadmin' as const, permissions: [...ADMIN_PERMISSIONS], active: true, bootstrap: true,
    })),
    ...records.filter(record => !record.removed && !system.includes(record.telegramId)).map(record => {
      const role = record.telegramId === developerId ? 'superadmin' : record.role as AdminRole
      return { ...record.toObject(), role, permissions: rolePermissions(role, record.permissions), bootstrap: record.telegramId === developerId }
    }),
  ]
}
export function canManageTarget(actorId: number, targetId: number) {
  return actorId !== targetId && targetId !== developerId &&
    (actorId === developerId || !bootstrapAdminIds().includes(targetId))
}
async function requireCanManage(actorId: number, targetId: number) {
  if (!canManageTarget(actorId, targetId) ||
      !(await isSuperAdmin(actorId))) throw new AdminPermissionError()
}
export async function upsertAdminAccess(input: { telegramId: number; role: AdminRole; permissions?: string[]; actorId: number; changeOnly?: boolean }) {
  if (!Object.hasOwn(ADMIN_ROLE_META, input.role)) throw new AdminPermissionError()
  await requireCanManage(input.actorId, input.telegramId)
  const before = await AdminAccessModel.findOne({ telegramId: input.telegramId }).lean()
  const permissions = rolePermissions(input.role, input.permissions)
  const system = bootstrapAdminIds().includes(input.telegramId)
  const existingOnly = input.changeOnly && !(system && !before?.developerOverride)
  const record = await AdminAccessModel.findOneAndUpdate(
    { telegramId: input.telegramId, ...(existingOnly && { active: true, removed: { $ne: true } }) },
    { $set: { role: input.role, permissions, active: true, removed: false, ...(system && { developerOverride: true }) },
      $setOnInsert: { addedBy: input.actorId } }, { upsert: !existingOnly, new: true, runValidators: true })
  if (!record) throw new AdminPermissionError()
  await auditLogService.createLog({ type: before && !before.removed ? 'admin.role_changed' : 'admin.access_added', actorType: 'admin', actorTelegramId: input.actorId, targetUserId: input.telegramId, metadata: before && !before.removed ? { oldRole: before.role, newRole: input.role } : { role: input.role } })
  return record
}
export async function setAdminPermission(input: { telegramId: number; permission: AdminPermission; enabled: boolean; actorId: number }) {
  const before = await AdminAccessModel.findOne({ telegramId: input.telegramId, active: true }).lean()
  if (!before || !optionalSections[before.role as AdminRole]?.includes(input.permission)) throw new AdminPermissionError()
  await requireCanManage(input.actorId, input.telegramId)
  const oldValue = before.permissions.includes(input.permission)
  const update = input.enabled ? { $addToSet: { permissions: input.permission } } : { $pull: { permissions: input.permission } }
  const record = await AdminAccessModel.findOneAndUpdate({ telegramId: input.telegramId, role: before.role, active: true }, update, { new: true })
  if (!record) throw new AdminPermissionError()
  await auditLogService.createLog({ type: 'admin.permission_changed', actorType: 'admin', actorTelegramId: input.actorId, targetUserId: input.telegramId, metadata: { permission: input.permission, oldValue, newValue: input.enabled } })
  return record
}
export async function disableAdminAccess(telegramId: number, actorId: number, remove = false) {
  await requireCanManage(actorId, telegramId)
  const filter = { telegramId, removed: { $ne: true }, ...(!remove && { active: true }) }
  const before = await AdminAccessModel.findOne(filter).lean()
  const system = bootstrapAdminIds().includes(telegramId)
  if (!before && !system) return null
  // Keep the override so an ID from ADMIN_IDS cannot regain access on removal.
  const record = await AdminAccessModel.findOneAndUpdate(system ? { telegramId } : filter,
    { $set: { active: false, ...(remove && { removed: true }), ...(system && { developerOverride: true }) },
      ...(system && { $setOnInsert: { role: 'superadmin', addedBy: actorId } }) }, { new: true, upsert: system })
  if (record) await auditLogService.createLog({ type: remove ? 'admin.access_removed' : 'admin.access_disabled', actorType: 'admin', actorTelegramId: actorId, targetUserId: telegramId, metadata: { role: record.role } })
  return record
}

export async function restoreAdminAccess(telegramId: number, actorId: number) {
  await requireCanManage(actorId, telegramId)
  const record = await AdminAccessModel.findOneAndUpdate(
    { telegramId, active: false, removed: { $ne: true } },
    { $set: { active: true } }, { new: true })
  if (!record) throw new AdminPermissionError()
  await auditLogService.createLog({ type: 'admin.access_restored', actorType: 'admin', actorTelegramId: actorId,
    targetUserId: telegramId, metadata: { role: record.role } })
  return record
}
