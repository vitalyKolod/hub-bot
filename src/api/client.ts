import { adminRemoveTeamMember, adminDeleteTeam, adminUpdateTeamName } from '../services/adminPanel.service.js'
import { hasAdminPermission } from '../services/adminAccess.service.js'
import { advanceDeletion, deletionKey, deletionWarning, startDeletion } from '../services/teamDeletion.js'
import { auditLogService } from '../services/auditLog.service.js'
import type { Api } from 'grammy'
import {
  addMemberToTeam,
  createTeam,
  validateTeamName,
  TeamNameValidationError,
  getTeamById,
  isTeamProductPurchaseLocked,
  transferTeamOwnership,
} from '../services/team.service.js'
import {
  validateInvite,
  consumeInvite,
  restoreInvite,
} from '../services/teamInvite.service.js'
import { manageInvites, releaseInvite } from './teamInvitations.js'
import { addToCart } from '../services/cart.service.js'
import { CartModel } from '../models/Cart.js'
import { PaymentModel } from '../models/Payment.js'
import { UserModel } from '../models/User.js'
import { getProduct } from '../config/products.js'
import { TeamModel } from '../models/Team.js'
import { updateDeviceRenewalDecision } from '../services/proPresenterRenewal.service.js'
import { serializePayment, serializeUser, teamOverview } from './serializers.js'
import { isTeamMember } from './auth/teamAccess.js'
import { createProtectedChatInvite } from '../services/groupJoinAccess.service.js'

export class WebError extends Error {
  constructor(
    message: string,
    public status = 422,
  ) {
    super(message)
  }
}
export async function requireTeam(id: string, userId: number, owner = false) {
  const team = /^[a-f0-9]{24}$/i.test(id) ? await getTeamById(id) : null
  if (!team || (!isTeamMember(team, userId) && team.ownerId !== userId))
    throw new WebError('Команда недоступна', 404)
  if (owner && team.ownerId !== userId) throw new WebError('Действие доступно администратору команды', 403)
  return team
}
export async function clientAction(
  path: string,
  userId: number,
  body: Record<string, unknown>,
  telegram: Api,
) {
  if (path === '/api/teams') {
    try {
      const team = await createTeam(
        userId,
        validateTeamName(typeof body.name === 'string' ? body.name : '', 3),
      )
      return { id: team.id }
    } catch (error) {
      if (error instanceof TeamNameValidationError) throw new WebError(error.message)
      throw error
    }
  }
  if (path === '/api/me/shortcuts' || path === '/api/me/vote') {
    let update
    if (path === '/api/me/shortcuts') {
      const allowed = ['/teams', '/subscriptions', '/news', '/forum', '/library', '/catalog', '/payments', '/support', '/guide', '/learning']
      const items = body.shortcuts
      if (!Array.isArray(items) || items.length > 3 || new Set(items).size !== items.length ||
        !items.every(item => allowed.includes(item))) throw new WebError('Выбери до трёх разных разделов')
      update = { shortcuts: items }
    } else {
      const { feature, vote } = body
      if ((feature !== 'library' && feature !== 'learning' && feature !== 'forum') || typeof vote !== 'boolean')
        throw new WebError('Проверь голос')
      update = { ['featureVotes.' + feature]: vote }
    }
    const result = await UserModel.updateOne({ telegramId: userId }, { $set: update })
    if (!result.matchedCount) throw new WebError('Пользователь не найден', 404)
    return { ok: true }
  }
  if (path === '/api/me') {
    const fields: Record<string, string> = {}
    for (const key of ['fio', 'city', 'church']) {
      const value = body[key]
      if (typeof value !== 'string' || !value.trim() || value.length > 100)
        throw new WebError('Заполни все поля, до 100 символов в каждом')
      fields[key] = value.trim()
    }
    if (fields.fio.length < 3) throw new WebError('Введи имя и фамилию')
    const previous = await UserModel.findOneAndUpdate({ telegramId: userId }, { $set: fields })
    if (!previous) throw new WebError('Пользователь не найден', 404)
    const changes = (['fio', 'church', 'city'] as const).filter((key) => previous[key] !== fields[key])
    if (changes.length)
      await auditLogService.createLog({
        type: 'user.profile_updated',
        actorType: 'user',
        actorTelegramId: userId,
        targetUserId: userId,
        metadata: { userName: fields.fio, field: changes.join(', '), change: 'Обновлено в ХАБ' },
      })
    return serializeUser({ ...previous.toObject(), ...fields })
  }
  if (path === '/api/invite') {
    const code = typeof body.code === 'string' ? body.code.toLowerCase() : ''
    if (!/^[a-f0-9]{8}$/.test(code)) throw new WebError('Проверь код приглашения')
    const invite = await validateInvite(code, userId)
    if (!invite.ok || !invite.team) throw new WebError('Приглашение недействительно или уже использовано')
    const team = invite.team
    if (body.decline === true) {
      if (invite.invite.recipient !== userId) throw new WebError('Приглашение недоступно', 404)
      const reason = typeof body.reason === 'string' ? body.reason.trim() : ''
      if (!reason || reason.length > 200) throw new WebError('Укажи причину отказа до 200 символов')
      await releaseInvite(code, userId, reason)
      await UserModel.updateOne({ telegramId: userId, pendingInviteCode: code }, { pendingInviteCode: null })
      return { declined: true }
    }
    if (team.ownerId === userId || team.members.some(m => m.telegramId === userId)) throw new WebError('Ты уже в этой команде')
    if (body.accept !== true) return { name: team.name }
    if (!(await consumeInvite(code, userId))) throw new WebError('Приглашение уже использовано')
    try {
      await addMemberToTeam(team.id, userId)
    } catch (error) {
      await restoreInvite(code, userId)
      throw error
    }
    const user = await UserModel.findOneAndUpdate({ telegramId: userId }, { pendingInviteCode: null })
    await telegram
      .sendMessage(team.ownerId, `${user?.fio || 'Участник'} присоединился к команде «${team.name}»`)
      .catch(() => console.warn('Invite notification failed'))
    return { id: team.id }
  }
  const match = path.match(/^\/api\/teams\/([a-f0-9]{24})\/(owner|remove-member|cart|chat|renewal|invites|rename|delete)$/i)
  if (!match) throw new WebError('Действие не найдено', 404)
  const [, id, action] = match
  if (action === 'delete') {
    const admin = body.admin === true
    if (admin) {
      if (!await hasAdminPermission(userId, 'teams.edit')) throw new WebError('Недостаточно прав', 403)
    } else await requireTeam(id, userId, true)
    const key = deletionKey('web', admin, userId, id)
    if (body.step === 'start') return { token: startDeletion(key), warning: deletionWarning }
    if (body.step !== 'confirm' && body.step !== 'cancel' && body.step !== 'delete') throw new WebError('Неверный шаг')
    const result = advanceDeletion(key, body.token, body.step)
    if (!result) throw new WebError('Подтверждение недействительно. Начни заново.', 409)
    if (body.step === 'confirm') return { token: result }
    if (body.step === 'delete') await adminDeleteTeam(id, admin ? userId : undefined, admin ? undefined : userId)
    return { ok: true }
  }
  const team = await requireTeam(id, userId, action !== 'chat')
  if (action === 'rename') {
    try {
      const name = validateTeamName(typeof body.name === 'string' ? body.name : '', 3)
      const result = await adminUpdateTeamName(id, name, undefined, userId)
      if (!result.matchedCount) throw new WebError('Команда недоступна', 403)
      return { name }
    } catch (error) {
      if (error instanceof TeamNameValidationError) throw new WebError(error.message)
      throw error
    }
  }
  if (action === 'invites') return manageInvites(team, userId, body)
  if (action === 'remove-member') {
    const target = body.target
    if (typeof target !== 'number' || target === userId || !team.members.some(m => m.telegramId === target && m.status === 'active'))
      throw new WebError('Выбери действующего участника команды', 409)
    await adminRemoveTeamMember(id, target, undefined, userId)
    return { released: true }
  }
  if (action === 'owner') {
    const target = Number(body.target)
    if (target === userId || !team.members.some((m) => m.telegramId === target && m.status === 'active'))
      throw new WebError('Выбери участника команды')
    await transferTeamOwnership(id, userId, target)
    await telegram
      .sendMessage(target, `Теперь ты администратор команды «${team.name}»`)
      .catch(() => console.warn('Ownership notification failed'))
    return { ok: true }
  }
  if (action === 'cart' && typeof body.remove === 'string') {
    await CartModel.updateOne({ teamId: id }, { $pull: { items: { _id: body.remove, status: 'pending' } } })
    return { ok: true }
  }
  const product = typeof body.product === 'string' ? getProduct(body.product) : undefined
  if (action === 'renewal') {
    if (!product || (!product.cartable && !['propresenter', 'yandex_360'].includes(product.id)) || typeof body.decline !== 'boolean')
      throw new WebError('Проверь данные подписки')
    const view = await teamOverview(team, userId, new Map())
    const sub = view.subscriptions.find(s => s.productId === product.id)
    if (!sub?.expiresAt || sub.status !== 'active' || body.expiresAt !== sub.expiresAt || sub.renewalPending)
      throw new WebError('Срок или статус подписки изменился. Открой подписку заново.', 409)
    const key = 'renewalDeclines.' + product.id
    const expires = new Date(sub.expiresAt)
    const result = await TeamModel.updateOne(
      { _id: id, ownerId: userId, updatedAt: team.updatedAt },
      body.decline ? { $set: { [key]: expires } } : { $unset: { [key]: 1 } },
    )
    if (!result.matchedCount) throw new WebError('Данные команды изменились. Открой подписку заново.', 409)
    if (product.id === 'propresenter')
      await updateDeviceRenewalDecision(telegram, id, expires, body.decline)
    return { ok: true }
  }
  if (!product?.cartable) throw new WebError('Продукт недоступен')
  if (action === 'chat') {
    const sub = team.subscriptions.get(product.id)
    if (sub?.status !== 'active' || !sub.expiresAt || sub.expiresAt.getTime() <= Date.now())
      throw new WebError('Подписка закончилась')
    const link = await createProtectedChatInvite(telegram, product.id, userId, true)
    if (!link) throw new WebError('Чат пока недоступен')
    return { url: link.invite_link }
  }
  if (await isTeamProductPurchaseLocked(id, product.id))
    throw new WebError('Продление откроется за 14 дней до окончания подписки')
  await addToCart(id, product.id)
  return { ok: true }
}
export async function purchases(userId: number) {
  return (await PaymentModel.find({ userId }).sort({ createdAt: -1 })).map(serializePayment)
}
