import { annualExpiry } from './subscriptionDate.js'
// services/adminPanel.service.ts
// Сервисный слой админ-панели. Переиспользует существующие модели напрямую,
// существующие team.service.ts / user.service.ts не трогает и не ломает.

import { UserModel } from '../models/User.js'
import { TeamModel } from '../models/Team.js'
import { GroupAccessRevocationModel } from '../models/GroupAccessRevocation.js'
import { ProPresenterDeviceModel, ProPresenterDeviceRequestModel } from '../models/ProPresenterDevice.js'
import { CartModel } from '../models/Cart.js'
import { releaseMemberSeat } from './teamInvite.service.js'
import { TeamInviteModel } from '../models/TeamInvite.js'
import { ProPresenterStreamModel } from '../models/ProPresenterStream.js'
import { ProPresenterWaitlistModel } from '../models/ProPresenterWaitlist.js'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { Yandex360MemberModel, Yandex360RequestModel } from '../models/Yandex360.js'
import { PAGE_SIZE, SUB_STATUSES } from '../constants/admin-panel.js'
import { getProduct } from '../config/products.js'
import {
  recordOperationalEvent,
  auditLogService,
  buildSubscriptionTargetId,
  type AuditActor,
} from './auditLog.service.js'
import { getRequestBatchTitle, renameRequestBatch, requestBatchCapacity } from './proPresenterWaitlist.service.js'

export const adminGetRequestBatchTitle = getRequestBatchTitle
export const adminRenameRequestBatch = renameRequestBatch

export async function adminListActiveSubscriptionTeams(productId: string, page: number) {
  const filter = {
    [`subscriptions.${productId}.status`]: 'active',
    [`subscriptions.${productId}.expiresAt`]: { $gt: new Date() },
  }
  const [teams, total] = await Promise.all([
    TeamModel.find(filter).sort({ name: 1 }).skip(page * PAGE_SIZE).limit(PAGE_SIZE),
    TeamModel.countDocuments(filter),
  ])
  return { teams, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

function adminAuditActor(adminTelegramId?: number): AuditActor {
  return adminTelegramId
    ? { actorType: 'admin', actorTelegramId: adminTelegramId }
    : { actorType: 'system' }
}

function escapeRegex(str: string) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Mongoose-сабдокумент -> обычный plain-объект. Без этого спред {...sub}
 * теряет поля (status/expiresAt/meta), т.к. спред берёт только "свои"
 * enumerable-свойства, а не то, что отдают геттеры сабдокумента. */
function toPlainSub(sub: any): any {
  if (!sub) return sub
  return sub.toObject ? sub.toObject() : sub
}

// ==================== САНАЦИЯ БИТЫХ ДАННЫХ ====================
// В "боевой" базе иногда встречаются подписки с некорректным значением status
// (лишние пробелы, старые/удалённые значения и т.п.). Mongoose валидирует ВЕСЬ
// документ команды при save(), поэтому одна битая запись в любом продукте
// блокирует сохранение чего угодно у этой команды. Чиним автоматически перед
// каждым save(), а не только у конкретного продукта, который редактируем.
const VALID_STATUSES = new Set<string>(SUB_STATUSES as unknown as string[])

function sanitizeTeamSubscriptions(team: any): boolean {
  let changed = false
  for (const [key, sub] of team.subscriptions.entries()) {
    if (!sub) continue
    const raw = sub.status
    const trimmed = typeof raw === 'string' ? raw.trim() : raw
    const fixedStatus = VALID_STATUSES.has(trimmed) ? trimmed : 'none'

    if (fixedStatus !== raw) {
      const plain = toPlainSub(sub)
      team.subscriptions.set(key, { ...plain, status: fixedStatus })
      changed = true
    }
  }
  return changed
}

/** save() с автопочинкой битых enum-значений в остальных продуктах команды */
async function saveTeam(team: any) {
  sanitizeTeamSubscriptions(team)
  return team.save()
}

// ==================== СПИСКИ / ПАГИНАЦИЯ ====================

export async function adminListUsers(page: number) {
  const skip = page * PAGE_SIZE
  const [users, total] = await Promise.all([
    UserModel.find().sort({ createdAt: -1 }).skip(skip).limit(PAGE_SIZE),
    UserModel.countDocuments(),
  ])
  return { users, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export async function adminListTeams(page: number) {
  const skip = page * PAGE_SIZE
  const [teams, total] = await Promise.all([
    TeamModel.find().sort({ createdAt: -1 }).skip(skip).limit(PAGE_SIZE),
    TeamModel.countDocuments(),
  ])
  return { teams, total, totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)) }
}

export async function adminSearchUsers(query: string) {
  const trimmed = query.trim()
  const isNumeric = /^\d+$/.test(trimmed)
  const or: any[] = [
    { username: new RegExp(escapeRegex(trimmed), 'i') },
    { fio: new RegExp(escapeRegex(trimmed), 'i') },
  ]
  if (isNumeric) or.push({ telegramId: Number(trimmed) })
  return UserModel.find({ $or: or }).limit(20)
}

export async function adminSearchTeams(query: string) {
  const trimmed = query.trim()
  const isNumeric = /^\d+$/.test(trimmed)
  const or: any[] = [{ name: new RegExp(escapeRegex(trimmed), 'i') }]
  if (isNumeric) or.push({ ownerId: Number(trimmed) })
  return TeamModel.find({ $or: or }).limit(20)
}

// ==================== ЮЗЕР: базовые поля ====================

export async function adminGetUser(telegramId: number) {
  return UserModel.findOne({ telegramId })
}

export async function adminUpdateUserField(
  telegramId: number,
  field: 'fio' | 'city' | 'church' | 'username',
  value: string,
  adminTelegramId?: number
) {
  const user = await UserModel.findOne({ telegramId }).select({ [field]: 1, fio: 1 })
  const result = await UserModel.updateOne({ telegramId }, { $set: { [field]: value } })
  if (result.matchedCount) {
    await auditLogService.createLog({
      type: 'user.profile_updated',
      ...adminAuditActor(adminTelegramId),
      targetUserId: telegramId,
      metadata: {
        userName: user?.fio,
        field,
        previousValue: (user as any)?.[field],
        newValue: value,
        change: `${field}: изменено`,
      },
    })
  }
  return result
}

export async function adminGetTeamsForUser(telegramId: number) {
  return TeamModel.find({
    $or: [{ ownerId: telegramId }, { 'members.telegramId': telegramId }],
  })
}

/**
 * Полностью удалить профиль пользователя из доменной модели.
 * Его собственные команды удаляются тем же путём, что и из карточки команды;
 * из чужих команд пользователь только исключается.
 */
export async function adminDeleteUser(telegramId: number, adminTelegramId?: number) {
  const user = await UserModel.findOne({ telegramId }).select({ _id: 1, fio: 1, username: 1 })
  if (!user) return null

  const ownedTeams = await TeamModel.find({ ownerId: telegramId }).select({ _id: 1 })
  const memberTeams = await TeamModel.find({
    ownerId: { $ne: telegramId },
    'members.telegramId': telegramId,
  }).select({ _id: 1, name: 1, ownerId: 1 })
  for (const team of ownedTeams) {
    await adminDeleteTeam(team._id.toString(), adminTelegramId)
  }

  // После передачи прав администратора приглашения и место в очереди принадлежат команде,
  // а не прежнему администратору. Сохраняем эти данные и перепривязываем к текущему owner.
  const invitesToReassign = await TeamInviteModel.find({ createdBy: telegramId }).select({
    _id: 1,
    teamId: 1,
    code: 1,
  })
  const waitlistToReassign = await ProPresenterWaitlistModel.find({
    requestedBy: telegramId,
  }).select({ _id: 1, teamId: 1 })
  const orphanInviteCodes: string[] = []
  let invitesReassigned = 0
  let waitlistEntriesReassigned = 0

  for (const invite of invitesToReassign) {
    const team = await TeamModel.findById(invite.teamId).select({ ownerId: 1 })
    if (team) {
      await TeamInviteModel.updateOne({ _id: invite._id }, { $set: { createdBy: team.ownerId } })
      invitesReassigned += 1
    } else {
      orphanInviteCodes.push(invite.code)
      await TeamInviteModel.deleteOne({ _id: invite._id })
    }
  }

  for (const entry of waitlistToReassign) {
    const team = await TeamModel.findById(entry.teamId).select({ ownerId: 1 })
    if (team) {
      await ProPresenterWaitlistModel.updateOne(
        { _id: entry._id },
        { $set: { requestedBy: team.ownerId } }
      )
      waitlistEntriesReassigned += 1
    } else {
      await ProPresenterWaitlistModel.deleteOne({ _id: entry._id })
    }
  }

  if (orphanInviteCodes.length) {
    await UserModel.updateMany(
      { pendingInviteCode: { $in: orphanInviteCodes } },
      { $set: { pendingInviteCode: null } }
    )
  }

  const [memberships, inviteHistory, supportTickets] = await Promise.all([
    TeamModel.updateMany(
      { 'members.telegramId': telegramId },
      { $pull: { members: { telegramId } } }
    ),
    TeamInviteModel.updateMany({ usedBy: telegramId }, { $set: { usedBy: null } }),
    SupportTicketModel.deleteMany({ userId: telegramId }),
  ])

  // В старых документах User встречались ссылки на участников, которых уже нет
  // в текущей схеме. Raw collection нужен, потому что strict Mongoose их отбрасывает.
  await Promise.all([
    UserModel.collection.updateMany(
      { telegramId: { $ne: telegramId } },
      {
        $pull: {
          volunteers: telegramId,
          'subscriptions.volunteers': { telegramId },
        },
      } as any
    ),
    UserModel.collection.updateMany(
      {
        telegramId: { $ne: telegramId },
        $or: [{ 'volunteer.ownerId': telegramId }, { ownerId: telegramId }],
      },
      { $unset: { volunteer: '', ownerId: '' }, $set: { isVolunteer: false } } as any
    ),
  ])

  // Запись участника может быть привязана по Telegram ID, по User ID или по обоим.
  // Удаляем её заявки до удаления профиля, чтобы повторная регистрация не
  // подхватила старую подписку и не упёрлась в уникальный индекс.
  const yandexMembers = await Yandex360MemberModel.find({
    $or: [{ telegramId }, { userId: user._id }],
  }).select({ _id: 1 })
  const yandexMemberIds = yandexMembers.map((member) => member._id)
  const yandexRequests = yandexMemberIds.length
    ? await Yandex360RequestModel.deleteMany({ memberId: { $in: yandexMemberIds } })
    : { deletedCount: 0 }
  const yandexMemberships = yandexMemberIds.length
    ? await Yandex360MemberModel.deleteMany({ _id: { $in: yandexMemberIds } })
    : { deletedCount: 0 }

  const deletedUser = await UserModel.deleteOne({ _id: user._id })
  if (!deletedUser.deletedCount) return null

  for (const team of memberTeams) {
    await auditLogService.createLog({
      type: 'team.member_removed',
      ...adminAuditActor(adminTelegramId),
      targetUserId: telegramId,
      targetTeamId: team._id.toString(),
      metadata: { teamName: team.name, memberTelegramId: telegramId, reason: 'user_deleted' },
    })
  }

  await auditLogService.createLog({
    type: 'user.deleted',
    ...adminAuditActor(adminTelegramId),
    targetUserId: telegramId,
    metadata: {
      userName: user.fio,
      username: user.username,
      ownedTeamsDeleted: ownedTeams.length,
      teamMembershipsRemoved: memberships.modifiedCount,
      yandexMembershipsDeleted: yandexMemberships.deletedCount,
      yandexRequestsDeleted: yandexRequests.deletedCount,
    },
  })

  return {
    ownedTeamsDeleted: ownedTeams.length,
    teamMembershipsRemoved: memberships.modifiedCount,
    invitesReassigned,
    inviteHistoryAnonymized: inviteHistory.modifiedCount,
    waitlistEntriesReassigned,
    supportTicketsDeleted: supportTickets.deletedCount,
    yandexMembershipsDeleted: yandexMemberships.deletedCount,
    yandexRequestsDeleted: yandexRequests.deletedCount,
  }
}

// ==================== КОМАНДА: базовые поля ====================

export async function adminGetTeam(teamId: string) {
  return TeamModel.findById(teamId)
}

export async function adminUpdateTeamName(teamId: string, name: string, adminTelegramId?: number, ownerId?: number) {
  const actor: AuditActor = ownerId ? { actorType: 'user', actorTelegramId: ownerId } : adminAuditActor(adminTelegramId)
  const team = await TeamModel.findById(teamId).select({ name: 1, ownerId: 1 })
  const nextName = name.trim()
  const result = await TeamModel.updateOne({ _id: teamId, ...(ownerId && { ownerId }) }, { $set: { name: nextName } })
  if (result.matchedCount) {
    await auditLogService.createLog({
      type: 'team.updated',
      ...actor,
      targetUserId: team?.ownerId,
      targetTeamId: teamId,
      metadata: {
        teamName: nextName,
        field: 'name',
        previousValue: team?.name,
        newValue: nextName,
        change: 'название изменено',
      },
    })
  }
  return result
}

/** Полностью удалить команду и все служебные документы, которые на неё ссылаются. */
export async function adminDeleteTeam(teamId: string, adminTelegramId?: number, ownerId?: number) {
  const actor: AuditActor = ownerId ? { actorType: 'user', actorTelegramId: ownerId } : adminAuditActor(adminTelegramId)
  const team = await TeamModel.findById(teamId).select({
    _id: 1,
    name: 1,
    ownerId: 1,
    subscriptions: 1,
  })
  if (!team) throw new Error('Команда не найдена')

  const invites = await TeamInviteModel.find({ teamId }).select({ code: 1, _id: 0 }).lean()
  const inviteCodes = invites.map((invite) => invite.code)

  const result = await TeamModel.deleteOne({ _id: team._id, ...(ownerId && { ownerId }) })
  if (!result.deletedCount) throw new Error('Не удалось удалить команду')
  const cleanup: Promise<unknown>[] = [
    ProPresenterDeviceModel.updateMany({ teamId, status: 'active' },
      { $set: { status: 'released', releasedAt: new Date() } }).exec(),
    ProPresenterDeviceRequestModel.updateMany({ teamId, status: 'pending' }, { $set: { status: 'rejected' } }).exec(),
    CartModel.deleteMany({ teamId }).exec(),
    TeamInviteModel.deleteMany({ teamId }).exec(),
    ProPresenterWaitlistModel.deleteMany({ teamId }).exec(),
  ]

  if (inviteCodes.length) {
    cleanup.push(
      UserModel.updateMany(
        { pendingInviteCode: { $in: inviteCodes } },
        { $set: { pendingInviteCode: null } }
      ).exec()
    )
  }

  await Promise.all(cleanup)
  if (team.subscriptions) {
    for (const [product, sub] of team.subscriptions.entries()) {
      if (!sub || sub.status === 'none') continue
      await auditLogService.createLog({
        type: 'subscription.disabled',
        ...actor,
        targetUserId: team.ownerId,
        targetTeamId: teamId,
        targetSubscriptionId: buildSubscriptionTargetId(teamId, product),
        metadata: {
          teamName: team.name,
          productId: product,
          productName: getProduct(product)?.name || product,
          previousStatus: sub.status,
          status: 'none',
          reason: 'team_deleted',
        },
      })
    }
  }
  await auditLogService.createLog({
    type: 'team.deleted',
    ...actor,
    targetUserId: team.ownerId,
    targetTeamId: teamId,
    metadata: { teamName: team.name, ownerTelegramId: team.ownerId },
  })
  return true
}

// ---- администратор ----

export async function adminTransferOwnership(
  teamId: string,
  newOwnerTelegramId: number,
  adminTelegramId?: number,
  selection?: { expectedOwnerId: number }
) {
  const team = await TeamModel.findById(teamId)
  // Telegram accepts an arbitrary ID. A CRM selection must still match the displayed team.
  const member = team?.members.find(m => m.telegramId === newOwnerTelegramId)
  if (selection && (team?.ownerId !== selection.expectedOwnerId ||
    newOwnerTelegramId === selection.expectedOwnerId || member?.status !== 'active')) return null
  if (!team) throw new Error('Команда не найдена')
  if (!(await UserModel.exists({ telegramId: newOwnerTelegramId, reg: 'done' }))) {
    if (selection) return null
    throw new Error('Пользователь не найден')
  }

  const previousOwnerTelegramId = team.ownerId
  if (!member) {
    team.members.push({ telegramId: newOwnerTelegramId, role: 'owner', status: 'active' } as any)
  }

  team.members = team.members.map((m: any) => {
    const obj = m.toObject ? m.toObject() : m
    if (obj.telegramId === team.ownerId) return { ...obj, role: 'member' }
    if (obj.telegramId === newOwnerTelegramId) return { ...obj, role: 'owner' }
    return obj
  }) as any

  team.ownerId = newOwnerTelegramId
  await saveTeam(team)
  if (!member) {
    await auditLogService.createLog({
      type: 'team.member_added',
      ...adminAuditActor(adminTelegramId),
      targetUserId: newOwnerTelegramId,
      targetTeamId: teamId,
      metadata: { teamName: team.name, memberTelegramId: newOwnerTelegramId },
    })
  }
  await auditLogService.createLog({
    type: 'team.updated',
    ...adminAuditActor(adminTelegramId),
    targetUserId: newOwnerTelegramId,
    targetTeamId: teamId,
    metadata: {
      teamName: team.name,
      field: 'ownerId',
      previousOwnerTelegramId,
      newOwnerTelegramId,
      change: 'администратор изменён',
    },
  })
  return team
}

// ---- участники ----

export async function adminAddTeamMember(
  teamId: string,
  telegramId: number,
  adminTelegramId?: number
) {
  const team = await TeamModel.findById(teamId)
  if (!team) throw new Error('Команда не найдена')
  if (!(await UserModel.exists({ telegramId, reg: 'done' }))) throw new Error('Пользователь ещё не зарегистрирован в ХАБе')

  const already = team.members.some((m: any) => m.telegramId === telegramId)
  if (already) return team

  team.members.push({ telegramId, role: 'member', status: 'active' } as any)
  await saveTeam(team)
  await auditLogService.createLog({
    type: 'team.member_added',
    ...adminAuditActor(adminTelegramId),
    targetUserId: telegramId,
    targetTeamId: teamId,
    metadata: { teamName: team.name, memberTelegramId: telegramId },
  })
  return team
}

export async function adminRemoveTeamMember(
  teamId: string,
  telegramId: number,
  adminTelegramId?: number,
  expectedOwnerId?: number,
) {
  if (telegramId === expectedOwnerId) throw new Error('Нельзя удалить администратора команды')
  // Claim the membership once, even if two tabs confirm at the same time.
  const before = await TeamModel.findOneAndUpdate(
    { _id: teamId, ownerId: expectedOwnerId ?? { $ne: telegramId },
      members: { $elemMatch: { telegramId, ...(expectedOwnerId && { status: 'active' }) } } },
    { $pull: { members: { telegramId } }, $inc: { __v: 1 } },
    { returnDocument: 'before' },
  )
  if (!before) throw new Error('Участник уже удалён или команда недоступна')
  const member = before.members.find(m => m.telegramId === telegramId)!
  if (member.status === 'active') {
    try {
      await releaseMemberSeat(teamId, before.ownerId, telegramId)
    } catch (error) {
      await TeamModel.updateOne({ _id: teamId, 'members.telegramId': { $ne: telegramId } },
        { $push: { members: member.toObject() } })
      throw error
    }
  }
  await recordOperationalEvent({
    type: 'team.member_removed',
    ...(expectedOwnerId ? { actorType: 'user' as const, actorTelegramId: expectedOwnerId } : adminAuditActor(adminTelegramId)),
    targetUserId: telegramId,
    targetTeamId: teamId,
    metadata: { teamName: before.name, memberTelegramId: telegramId },
  })
  return TeamModel.findById(teamId)
}

async function queueRevocationForTeam(team: any, productId: string, previous?: any) {
  const subscription = previous || team.subscriptions.get(productId)
  const flow = Number(subscription?.meta?.flowNumber)
  const stream = productId === 'propresenter' && flow
    ? await ProPresenterStreamModel.findOne({ flowNumber: flow }) : null
  const chatId = productId === 'propresenter'
    ? Number(stream?.chatId || process.env[`PROPRESENTER_FLOW_${flow}_CHAT_ID`]) || 0 : Number(getProduct(productId)?.groupId) || 0
  if (!chatId) return
  for (const member of team.members) {
    if (member.status !== 'active') continue
    await GroupAccessRevocationModel.updateOne(
      { chatId, telegramId: member.telegramId },
      { $setOnInsert: { chatId, telegramId: member.telegramId, productId,
        teamId: String(team._id), status: 'pending' } },
      { upsert: true }
    )
  }
}

// ---- подписки команды: subscriptions — Map<productId, {status, expiresAt, meta}> ----

export async function adminSetTeamSubStatus(
  teamId: string,
  product: string,
  status: string,
  adminTelegramId?: number
) {
  const team = await TeamModel.findById(teamId)
  if (!team) throw new Error('Команда не найдена')
  const hadCurrent = team.subscriptions.has(product)
  const current = toPlainSub(team.subscriptions.get(product)) || { meta: {} }
  team.subscriptions.set(product, { ...current, status } as any)
  await saveTeam(team)
  if (['expired', 'none', 'rejected'].includes(status)) await queueRevocationForTeam(team, product)
  const base = {
    ...adminAuditActor(adminTelegramId),
    targetUserId: team.ownerId,
    targetTeamId: teamId,
    targetSubscriptionId: buildSubscriptionTargetId(teamId, product),
    metadata: {
      teamName: team.name,
      productId: product,
      productName: getProduct(product)?.name || product,
      previousStatus: current.status || 'none',
      status,
    },
  }
  if ((!hadCurrent || !current.status) && status !== 'none') {
    await auditLogService.createLog({ type: 'subscription.created', ...base })
  }
  if (status === 'active' && current.status !== 'active') {
    await auditLogService.createLog({ type: 'subscription.activated', ...base })
  } else if (status === 'expired' && current.status !== 'expired') {
    await auditLogService.createLog({ type: 'subscription.expired', ...base })
  } else if (['none', 'rejected'].includes(status) && current.status !== status) {
    await auditLogService.createLog({ type: 'subscription.disabled', ...base })
  }
  return team
}

export async function adminSetTeamSubExpiry(
  teamId: string,
  product: string,
  expiresAt: Date | null,
  adminTelegramId?: number
) {
  const team = await TeamModel.findById(teamId)
  if (!team) throw new Error('Команда не найдена')
  const current = toPlainSub(team.subscriptions.get(product)) || { status: 'none', meta: {} }
  team.subscriptions.set(product, { ...current, expiresAt,
    status: expiresAt && expiresAt > new Date() ? 'active' : current.status,
  } as any)
  await saveTeam(team)
  const previousExpiry = current.expiresAt ? new Date(current.expiresAt) : null
  if (expiresAt && (!previousExpiry || expiresAt > previousExpiry)) {
    await auditLogService.createLog({
      type: 'subscription.renewed',
      ...adminAuditActor(adminTelegramId),
      targetUserId: team.ownerId,
      targetTeamId: teamId,
      targetSubscriptionId: buildSubscriptionTargetId(teamId, product),
      metadata: {
        teamName: team.name,
        productId: product,
        productName: getProduct(product)?.name || product,
        previousExpiresAt: previousExpiry,
        expiresAt,
      },
    })
  }
  return team
}

export async function adminExtendTeamSub(
  teamId: string,
  product: string,
  years = 1,
  adminTelegramId?: number
) {
  const team = await TeamModel.findById(teamId)
  if (!team) throw new Error('Команда не найдена')

  const current = toPlainSub(team.subscriptions.get(product))
  const now = new Date()
  const wasActive =
    !!current && current.status === 'active' && current.expiresAt && current.expiresAt > now

  const dateBase = wasActive ? current.expiresAt : now
  const expiresAt = annualExpiry(dateBase, years)

  team.subscriptions.set(product, {
    status: 'active',
    expiresAt,
    meta: current?.meta || {},
  } as any)

  await saveTeam(team)
  const auditBase = {
    ...adminAuditActor(adminTelegramId),
    targetUserId: team.ownerId,
    targetTeamId: teamId,
    targetSubscriptionId: buildSubscriptionTargetId(teamId, product),
    metadata: {
      teamName: team.name,
      productId: product,
      productName: getProduct(product)?.name || product,
      previousExpiresAt: current?.expiresAt || null,
      expiresAt,
    },
  }
  if (!current || ['none', 'rejected'].includes(current.status)) {
    await auditLogService.createLog({ type: 'subscription.created', ...auditBase })
    await auditLogService.createLog({ type: 'subscription.activated', ...auditBase })
  } else {
    await auditLogService.createLog({ type: 'subscription.renewed', ...auditBase })
  }
  return expiresAt
}

export async function adminResetTeamSub(teamId: string, product: string, adminTelegramId?: number) {
  const team = await TeamModel.findById(teamId)
  if (!team) throw new Error('Команда не найдена')
  const current = toPlainSub(team.subscriptions.get(product))
  team.subscriptions.set(product, { status: 'none', expiresAt: null, meta: {} } as any)
  await saveTeam(team)
  await queueRevocationForTeam(team, product, current)
  if (current?.status && current.status !== 'none') {
    await auditLogService.createLog({
      type: 'subscription.disabled',
      ...adminAuditActor(adminTelegramId),
      targetUserId: team.ownerId,
      targetTeamId: teamId,
      targetSubscriptionId: buildSubscriptionTargetId(teamId, product),
      metadata: {
        teamName: team.name,
        productId: product,
        productName: getProduct(product)?.name || product,
        previousStatus: current.status,
        status: 'none',
      },
    })
  }
  return team
}

// ==================== ПОТОКИ PROPRESENTER (справочник — всё из БД) ====================

export async function adminGetAllStreams() {
  return ProPresenterStreamModel.find().sort({ flowNumber: 1 })
}

/** Счётчики списка потоков одним чтением команд и одним чтением пользователей. */
export async function adminGetAllStreamCounts(flowNumbers: number[]) {
  const teams = await TeamModel.find({
    'subscriptions.propresenter.status': 'active',
    'subscriptions.propresenter.meta.flowNumber': { $in: flowNumbers },
  }).select({ ownerId: 1, members: 1, 'subscriptions.propresenter.meta.flowNumber': 1 }).lean()

  const counts = new Map<number, { teamCount: number; userCount: number }>()
  const memberIdsByFlow = new Map<number, Set<number>>()
  for (const team of teams) {
    const flowNumber = Number(team.subscriptions?.propresenter?.meta?.flowNumber)
    if (!memberIdsByFlow.has(flowNumber)) memberIdsByFlow.set(flowNumber, new Set())
    const memberIds = memberIdsByFlow.get(flowNumber)!
    counts.set(flowNumber, { teamCount: (counts.get(flowNumber)?.teamCount || 0) + 1, userCount: 0 })
    memberIds.add(team.ownerId)
    for (const member of team.members) if (member.status === 'active') memberIds.add(member.telegramId)
  }

  const allMemberIds = [...new Set([...memberIdsByFlow.values()].flatMap((ids) => [...ids]))]
  if (allMemberIds.length) {
    const users = await UserModel.find({ telegramId: { $in: allMemberIds }, reg: 'done' })
      .select({ telegramId: 1, _id: 0 }).lean()
    const registeredIds = new Set(users.map((user) => user.telegramId))
    for (const [flowNumber, memberIds] of memberIdsByFlow) {
      counts.get(flowNumber)!.userCount = [...memberIds].filter((id) => registeredIds.has(id)).length
    }
  }
  return counts
}

export async function adminGetStream(flowNumber: number) {
  return ProPresenterStreamModel.findOne({ flowNumber })
}

export async function adminUpdateStream(
  flowNumber: number,
  updates: Partial<{
    email: string
    password: string
    chatLink: string
    capacity: number
    renewalUsd: number
    connectionUsd: number
    status: 'active' | 'closed'
  }>
) {
  const stream = await ProPresenterStreamModel.findOneAndUpdate(
    { flowNumber },
    { $set: updates },
    { new: true }
  )
  if (!stream) return null

  const teamUpdates: Record<string, string> = {}
  if (updates.email !== undefined) {
    teamUpdates['subscriptions.propresenter.meta.email'] = updates.email
  }
  if (updates.password !== undefined) {
    teamUpdates['subscriptions.propresenter.meta.password'] = updates.password
  }
  if (updates.chatLink !== undefined) {
    teamUpdates['subscriptions.propresenter.meta.chatLink'] = updates.chatLink
  }

  if (Object.keys(teamUpdates).length) {
    await TeamModel.updateMany(
      {
        'subscriptions.propresenter.meta.flowNumber': flowNumber,
        'subscriptions.propresenter.status': { $in: ['active', 'expired'] },
      },
      { $set: teamUpdates }
    )
  }

  return stream
}

export async function adminSetStreamExpiry(
  flowNumber: number,
  expiresAt: Date | null,
  adminTelegramId?: number,
  paidTeamIds?: string[]
) {
  const previous = await ProPresenterStreamModel.findOne({ flowNumber }).select({ expiresAt: 1 })
  const stream = await ProPresenterStreamModel.findOneAndUpdate(
    { flowNumber },
    { $set: { expiresAt } },
    { new: true }
  )
  await TeamModel.updateMany(
    {
      'subscriptions.propresenter.meta.flowNumber': flowNumber,
      'subscriptions.propresenter.status': { $in: ['active', 'expired'] },
      ...(paidTeamIds ? { _id: { $in: paidTeamIds } } : {}),
    },
    {
      $set: {
        'subscriptions.propresenter.expiresAt': expiresAt,
        // Если администратор поставил новую будущую дату, доступ потока восстанавливается.
        ...(expiresAt && expiresAt > new Date()
          ? { 'subscriptions.propresenter.status': 'active' }
          : {}),
      },
    }
  )
  if (stream) {
    await auditLogService.createLog({
      type: 'propresenter.stream_date_changed',
      ...adminAuditActor(adminTelegramId),
      metadata: {
        flowNumber,
        previousExpiresAt: previous?.expiresAt || null,
        expiresAt,
        change: 'дата окончания изменена',
      },
    })
  }
  return stream
}

export async function adminCreateStream(data: {
  email: string
  password: string
  chatLink?: string
  capacity?: number
  adminTelegramId?: number
}) {
  const last = await ProPresenterStreamModel.findOne().sort({ flowNumber: -1 })
  const flowNumber = (last?.flowNumber || 0) + 1
  const stream = await ProPresenterStreamModel.create({
    flowNumber,
    email: data.email,
    password: data.password,
    chatLink: data.chatLink || '',
    capacity: data.capacity || 30,
    status: 'active',
  })
  await auditLogService.createLog({
    type: 'propresenter.stream_created',
    ...adminAuditActor(data.adminTelegramId),
    metadata: { flowNumber, capacity: stream.capacity },
  })
  return stream
}

export async function adminCreateStreamFromWaitlist(data: {
  flowNumber: number
  email: string
  password: string
  chatLink?: string
  expiresAt: Date
  adminTelegramId?: number
}) {
  const existing = await ProPresenterStreamModel.findOne({ flowNumber: data.flowNumber })
  if (existing) throw new Error(`Поток #${data.flowNumber} уже существует`)

  const entries = await ProPresenterWaitlistModel.find({
    status: 'pending',
    assignedFlowNumber: data.flowNumber,
  }).sort({ createdAt: 1 })
  if (!entries.length) throw new Error('В этой партии нет заявок')
  const requestedSeats = entries.reduce((total, entry) => total + (entry.deviceCount || 1), 0)
  const capacity = requestBatchCapacity(requestedSeats)
  if (requestedSeats !== capacity) throw new Error(`Поток не заполнен устройствами: ${requestedSeats}/${capacity}`)

  const stream = await ProPresenterStreamModel.create({
    flowNumber: data.flowNumber,
    email: data.email,
    password: data.password,
    chatLink: data.chatLink || '',
    capacity,
    status: 'active',
    expiresAt: data.expiresAt,
  })

  await auditLogService.createLog({
    type: 'propresenter.stream_created',
    ...adminAuditActor(data.adminTelegramId),
    metadata: { flowNumber: data.flowNumber, capacity, expiresAt: data.expiresAt },
  })

  for (const entry of entries) {
    const team = await TeamModel.findById(entry.teamId)
    if (!team) continue
    team.subscriptions.set('propresenter', {
      status: 'active',
      expiresAt: data.expiresAt,
      meta: {
        flowNumber: data.flowNumber,
        email: data.email,
        password: data.password,
        chatLink: data.chatLink || '',
      },
    } as any)
    await saveTeam(team)
    const subBase = {
      ...adminAuditActor(data.adminTelegramId),
      targetUserId: team.ownerId,
      targetTeamId: team._id.toString(),
      targetSubscriptionId: buildSubscriptionTargetId(team._id.toString(), 'propresenter'),
      metadata: {
        teamName: team.name,
        productId: 'propresenter',
        productName: getProduct('propresenter')?.name || 'ProPresenter',
        flowNumber: data.flowNumber,
        expiresAt: data.expiresAt,
      },
    }
    await auditLogService.createLog({ type: 'subscription.created', ...subBase })
    await auditLogService.createLog({ type: 'subscription.activated', ...subBase })
    await auditLogService.createLog({ type: 'propresenter.team_added', ...subBase })
  }

  await ProPresenterWaitlistModel.updateMany(
    { status: 'pending', assignedFlowNumber: data.flowNumber },
    { $set: { status: 'assigned' } }
  )

  return { stream, entries }
}

export async function adminDeleteStream(flowNumber: number) {
  const res = await ProPresenterStreamModel.deleteOne({ flowNumber })
  if (!res.deletedCount) throw new Error('Поток не найден')
  return true
}

// ---- команды внутри потока (доступ к ProPresenter выдаётся команде целиком) ----

/** Команды, у которых прямо сейчас активна подписка propresenter именно на этот поток */
export async function adminGetTeamsInStream(flowNumber: number) {
  return TeamModel.find({
    'subscriptions.propresenter.status': 'active',
    'subscriptions.propresenter.meta.flowNumber': flowNumber,
  })
}

/** Уникальные зарегистрированные пользователи команд выбранного потока. */
export async function adminGetUserIdsInStream(flowNumber: number): Promise<number[]> {
  const teams = await adminGetTeamsInStream(flowNumber)
  const memberIds = new Set<number>()
  for (const team of teams) {
    memberIds.add(team.ownerId)
    for (const member of team.members) {
      if (member.status === 'active') memberIds.add(member.telegramId)
    }
  }
  if (!memberIds.size) return []

  const users = await UserModel.find({ telegramId: { $in: [...memberIds] }, reg: 'done' })
    .select({ telegramId: 1, _id: 0 })
    .lean()
  return users.map((user) => user.telegramId)
}

/** Сколько команд уже сидит в потоке (источник правды — сами команды, а не отдельный счётчик) */
export async function adminGetStreamOccupancy(flowNumber: number): Promise<number> {
  return TeamModel.countDocuments({
    'subscriptions.propresenter.status': 'active',
    'subscriptions.propresenter.meta.flowNumber': flowNumber,
  })
}

export class StreamAssignmentError extends Error {}

/** Посадить команду в поток: копирует email/password/chatLink/дату из справочника потоков */
export async function adminAddTeamToStream(
  teamId: string,
  flowNumber: number,
  adminTelegramId?: number,
  expectedFlow?: number | null
) {
  const stream = await ProPresenterStreamModel.findOne({ flowNumber })
  if (!stream) throw new StreamAssignmentError('Поток не найден')

  const team = await TeamModel.findById(teamId)
  if (!team) throw new StreamAssignmentError('Команда не найдена')

  const already = toPlainSub(team.subscriptions.get('propresenter'))
  const alreadyInThisStream =
    already?.status === 'active' && Number(already?.meta?.flowNumber) === flowNumber

  if (expectedFlow !== undefined) {
    const current = already?.status === 'active' ? Number(already.meta?.flowNumber) || null : null
    if (alreadyInThisStream || current !== expectedFlow)
      throw new StreamAssignmentError('Поток команды изменился. Найди команду заново.')
  }

  if (!alreadyInThisStream && stream.status !== 'active') {
    throw new StreamAssignmentError('Поток закрыт — сначала открой его ("🟢 Открыть поток")')
  }

  if (!alreadyInThisStream) {
    const occupancy = await adminGetStreamOccupancy(flowNumber)
    if (occupancy >= (stream.capacity || 30)) {
      throw new StreamAssignmentError(`В потоке уже максимум команд (${stream.capacity})`)
    }
  }

  team.subscriptions.set('propresenter', {
    status: 'active',
    expiresAt: stream.expiresAt || null,
    meta: {
      flowNumber: stream.flowNumber,
      email: stream.email,
      password: stream.password,
      chatLink: stream.chatLink,
    },
  } as any)

  await saveTeam(team)
  await ProPresenterWaitlistModel.updateMany(
    { teamId, status: 'pending' },
    { $set: { status: 'assigned', assignedFlowNumber: flowNumber } }
  )
  if (!alreadyInThisStream) {
    const subBase = {
      ...adminAuditActor(adminTelegramId),
      targetUserId: team.ownerId,
      targetTeamId: teamId,
      targetSubscriptionId: buildSubscriptionTargetId(teamId, 'propresenter'),
      metadata: {
        teamName: team.name,
        productId: 'propresenter',
        productName: getProduct('propresenter')?.name || 'ProPresenter',
        flowNumber,
        expiresAt: stream.expiresAt,
      },
    }
    if (!already || ['none', 'rejected'].includes(already.status)) {
      await auditLogService.createLog({ type: 'subscription.created', ...subBase })
    }
    await auditLogService.createLog({ type: 'subscription.activated', ...subBase })
    await auditLogService.createLog({ type: 'propresenter.team_added', ...subBase })
  }
  return team
}

/** Убрать команду из потока (сбрасывает её подписку propresenter в "нет подписки") */
export async function adminRemoveTeamFromStream(teamId: string, adminTelegramId?: number) {
  const team = await TeamModel.findById(teamId)
  if (!team) throw new Error('Команда не найдена')
  team.subscriptions.set('propresenter', { status: 'none', expiresAt: null, meta: {} } as any)
  await saveTeam(team)
  await auditLogService.createLog({
    type: 'subscription.disabled',
    ...adminAuditActor(adminTelegramId),
    targetUserId: team.ownerId,
    targetTeamId: teamId,
    targetSubscriptionId: buildSubscriptionTargetId(teamId, 'propresenter'),
    metadata: {
      teamName: team.name,
      productId: 'propresenter',
      productName: getProduct('propresenter')?.name || 'ProPresenter',
      status: 'none',
    },
  })
  return team
}

// ==================== ВСПОМОГАТЕЛЬНОЕ ====================

/** "31.12.2026" -> Date | null (кидает Error если формат не распознан) */
export function parseDateInput(text: string): Date | null {
  const t = text.trim().toLowerCase()
  if (t === '-' || t === 'нет' || t === 'none') return null

  const m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
  if (!m) {
    throw new Error('Формат даты: ДД.ММ.ГГГГ (например 31.12.2026), либо "-" чтобы очистить')
  }
  const [, dd, mm, yyyy] = m
  const date = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd), 23, 59, 59, 999))
  if (date.getUTCDate() !== Number(dd) || date.getUTCMonth() !== Number(mm) - 1 || date.getUTCFullYear() !== Number(yyyy)) {
    throw new Error('Некорректная дата')
  }
  return date
}
