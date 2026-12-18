import type { Api } from 'grammy'
import { UserModel } from '../models/User.js'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { TeamModel } from '../models/Team.js'
import { getAdminAccess } from './adminAccess.service.js'

function membership(id: number) {
  return { $or: [{ ownerId: id }, { members: { $elemMatch: { telegramId: id, status: 'active' } } }] }
}

export async function canContact(actor: number, target: number, ticket?: string | null) {
  if (!Number.isSafeInteger(target) || target <= 0) return false
  const access = await getAdminAccess(actor)
  if (!access?.permissions.includes('users.view')) {
    const filter = access?.permissions.includes('teams.view')
      ? membership(target) : { $and: [membership(actor), membership(target)] }
    const client = ticket && /^[a-f0-9]{24}$/i.test(ticket) && access?.permissions.includes('support.view') &&
      await SupportTicketModel.exists({ _id: ticket, userId: target })
    if (!client && !await TeamModel.exists(filter)) return false
  }
  return !!await UserModel.exists({ telegramId: target })
}

export async function syncUsername(telegramId: number, username?: string) {
  await UserModel.updateOne(
    { telegramId, username: username ? { $ne: username } : { $exists: true } },
    username ? { $set: { username } } : { $unset: { username: 1 } },
  )
}

// Never navigate to a stored handle. Telegram can reassign it to another account.
export async function resolveContact(api: Api, target: number) {
  const chat = await api.getChat(target).catch(() => null)
  if (chat?.type === 'private' && chat.id === target) {
    await syncUsername(target, chat.username)
    if (chat.username) return { username: chat.username, url: 'https://t.me/' + encodeURIComponent(chat.username) }
  }
  const bot = await api.getMe()
  return { username: chat ? null : undefined, url: 'https://t.me/' + bot.username + '?start=dm_' + target }
}
