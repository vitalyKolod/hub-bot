import type { Api } from 'grammy'
import { deliverPublication, telegramParts } from '../services/telegramPublication.js'
import { recordOperationalEvent } from '../services/auditLog.service.js'
import { parsePublication } from './publication.js'
import { createHash } from 'node:crypto'
import { invitationNotices } from './teamInvitations.js'
import { notifyDevices } from '../services/webPush.js'
import mongoose from 'mongoose'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { SupportMessageModel } from '../models/SupportMessage.js'
import { TeamModel } from '../models/Team.js'
import { PaymentModel } from '../models/Payment.js'
import { UserModel } from '../models/User.js'
import { getProduct } from '../config/products.js'
import type { ResolvedAdminAccess } from '../services/adminAccess.service.js'
import { WebError } from './client.js'
const Announcement = mongoose.model(
  'HubAnnouncement',
  new mongoose.Schema(
    {
      title: { type: String, required: true },
      text: { type: String, required: true },
      kind: { type: String, enum: ['update', 'broadcast'], default: 'update' },
      author: Number,
      rich: Boolean,
      content: { type: mongoose.Schema.Types.Mixed, select: false },
    },
    { timestamps: true },
  ),
)
const Read = mongoose.model(
  'HubInbox',
  new mongoose.Schema({ uid: { type: Number, unique: true }, seenAt: Date, adminSeenAt: Date, supportSeenAt: Date, adminSupportSeenAt: Date,
    dismissed: [String], adminDismissed: [String] }),
)
export async function publication(id: string) {
  const item = await Announcement.findOne({ _id: id, rich: true }).select('+content').lean()
  if (!item?.content) throw new WebError('Публикация недоступна', 404)
  return item.content
}
export async function publish(uid: number, body: { content?: unknown; kind?: unknown; title?: unknown; text?: unknown; telegram?: boolean; requestId?: string }, api?: Api) {
  const rich = body?.content === undefined ? undefined : parsePublication(body.content)
  const title = typeof body?.title === 'string' ? body.title.trim() : '',
    text = rich?.text ?? (typeof body?.text === 'string' ? body.text.trim() : '')
  if (!title || title.length > 90 || !text || text.length > 1500)
    throw new WebError('Проверь заголовок и текст')
  const kind = body.kind ?? 'update'
  if (kind !== 'update' && kind !== 'broadcast') throw new WebError('Проверь тип публикации')
  const send = body.telegram === true
  if (send && (!api || !rich || !body.requestId)) throw new WebError('Проверь настройки отправки в Telegram')
  if (body.requestId !== undefined && (typeof body.requestId !== 'string' || !/^[a-f0-9-]{36}$/i.test(body.requestId)))
    throw new WebError('Открой редактор заново')
  const parts = send && rich ? telegramParts(rich.content, title, kind === 'update') : undefined
  if (parts && parts.messages.length > 3) throw new WebError('Слишком много длинных ссылок для Telegram. Перенеси их в кнопки.')
  const recipients = send ? await UserModel.distinct('telegramId', { reg: 'done' }) : []
  const id = body.requestId && createHash('sha256').update(uid + ':' + body.requestId).digest('hex').slice(0, 24)
  try {
    await Announcement.create({ ...(id && { _id: id }), title, text, author: uid, kind, rich: !!rich, content: rich?.content })
  } catch (error) {
    if (id && (error as { code?: number }).code === 11000) return { ok: true }
    throw error
  }
  const log = (counts?: { delivered: number; failed: number }) => recordOperationalEvent({
    type: 'admin.publication', actorType: 'admin', actorTelegramId: uid, notify: false,
    metadata: { operation: title, result: send ? 'ХАБ и Telegram' : 'ХАБ', ...counts },
  })
  if (api && parts) {
    void deliverPublication(api, recipients, parts).then(log)
  } else void log()
  void notifyDevices(null, title, '/?inbox=1').catch(() => console.warn('Push unavailable'))
  return { ok: true }
}
export async function dismissNotice(uid: number, id: unknown, crm: boolean) {
  if (typeof id !== 'string' || !/^[a-f0-9]{32}$/.test(id)) throw new WebError('Проверь уведомление')
  const field = crm ? 'adminDismissed' : 'dismissed'
  await Read.updateOne({ uid }, { $push: { [field]: { $each: [id], $slice: -256 } } }, { upsert: true })
  return { ok: true }
}

export async function markSeen(uid: number, at: unknown, crm = false, support = false) {
  const time = typeof at === 'string' ? Date.parse(at) : NaN
  if (!Number.isFinite(time) || time > Date.now()) throw new WebError('Проверь время уведомлений')
  const field = support ? (crm ? 'adminSupportSeenAt' : 'supportSeenAt') : (crm ? 'adminSeenAt' : 'seenAt')
  await Read.updateOne({ uid }, { $max: { [field]: new Date(time) } }, { upsert: true })
  return { ok: true }
}
export async function inbox(uid: number, access: ResolvedAdminAccess | null, crm = false) {
  const at = new Date()
  const permissions = crm ? access?.permissions || [] : []
  const tickets = crm && !permissions.includes('support.view') ? [] :
    await SupportTicketModel.find(crm ? { status: 'open' } : { userId: uid, status: 'open' }).select('_id userId').lean()
  const mine = tickets.map(ticket => ticket._id)
  const [
    read,
    news,
    personal,
    admin,
    answers,
    questions,
    users,
    pendingPayments,
    invitations,
  ] = await Promise.all([
    Read.findOne({ uid }).lean(),
    crm ? [] : Announcement.find().sort({ createdAt: -1, _id: -1 }).limit(8).lean(),
    crm ? [] : PaymentModel.find({ userId: uid })
      .select('status productId updatedAt teamId amount currency rejectionReason')
      .sort({ updatedAt: -1 })
      .limit(8)
      .lean(),
    permissions.includes('payments.view')
      ? PaymentModel.find({ status: 'pending' })
          .select('createdAt productId teamId amount currency')
          .sort({ _id: -1 })
          .limit(8)
          .lean()
      : [],
    crm ? [] : SupportMessageModel.find({ ticketId: { $in: mine }, senderType: 'admin' })
      .sort({ _id: -1 })
      .limit(6)
      .select('createdAt ticketId readAt text attachments.type')
      .lean(),
    permissions.includes('support.view')
      ? SupportMessageModel.find({ ticketId: { $in: mine }, senderType: 'user' })
          .sort({ _id: -1 })
          .limit(8)
          .select('createdAt ticketId readAt text attachments.type')
          .lean()
      : [],
    permissions.includes('users.view')
      ? UserModel.find({ reg: 'done' }).select('createdAt fio city telegramId').sort({ _id: -1 }).limit(4).lean()
      : [],
    permissions.includes('payments.view') ? PaymentModel.countDocuments({ status: 'pending' }) : 0,
    crm ? [] : invitationNotices(uid),
  ])
  const senders = new Map(tickets.map(t => [String(t._id), t.userId]))
  const teamIds = [...personal, ...admin].map(p => p.teamId).filter(id => mongoose.isObjectIdOrHexString(id))
  const [customers, teams] = await Promise.all([
    questions.length ? UserModel.find({ telegramId: { $in: questions.map(m => senders.get(String(m.ticketId))).filter(id => id !== undefined) } })
      .select('telegramId fio username').lean() : [],
    teamIds.length ? TeamModel.find({ _id: { $in: teamIds } }).select('name').lean() : [],
  ])
  const names = new Map(customers.map(u => [u.telegramId, u.fio || u.username]))
  const teamNames = new Map(teams.map(t => [String(t._id), t.name]))
  function paymentText(p: { teamId: string; productId: string; amount: number; currency: string }) {
    return [teamNames.get(p.teamId), getProduct(p.productId)?.name || 'Заказ ХАБ',
      p.amount.toLocaleString('ru-RU') + (p.currency === 'rub' ? ' ₽' : ' $')].filter(Boolean).join(' · ')
  }
  function preview(message: { text?: string | null; attachments: { type: string }[] }) {
    return message.text?.trim().replace(/\s+/g, ' ').slice(0, 140) ||
      (message.attachments?.[0]?.type === 'voice' ? 'Голосовое сообщение' : 'Вложение')
  }
  const seen = crm ? read?.adminSeenAt : read?.seenAt
  const supportSeen = crm ? read?.adminSupportSeenAt : read?.supportSeenAt
  const newSupport = mine.length ? (await SupportMessageModel.distinct('ticketId', {
    ticketId: { $in: mine }, senderType: crm ? 'user' : 'admin', readAt: null,
    createdAt: { ...(supportSeen && { $gt: supportSeen }), $lte: at },
  })).length : 0
  const hidden = new Set(crm ? read?.adminDismissed : read?.dismissed)
  const items = [
    ...invitations,
    ...news.map((n) => ({ sourceId: String(n._id), publicationId: n.rich ? String(n._id) : undefined, kind: n.kind || 'update', title: n.title, text: n.text, time: n.createdAt })),
    ...personal.map((p) => ({ sourceId: String(p._id),
      paymentStatus: p.status,
      teamId: p.teamId,
      rejectionReason: p.status === 'rejected' ? p.rejectionReason : undefined,
      title: {
        accepted: 'Платёж принят',
        rejected: 'Платёж отклонён',
        pending: 'Чек на проверке',
        processing: 'Платёж обрабатывается',
      }[p.status],
      text: paymentText(p),
      product: p.productId,
      paymentId: String(p._id),
      time: p.updatedAt,
      href: '/payments',
    })),
    ...admin.map((p) => ({ sourceId: String(p._id),
      title: 'Новый чек на проверку',
      paymentStatus: 'pending',
      text: paymentText(p),
      product: p.productId,
      paymentId: String(p._id),
      time: p.createdAt,
      href: '/admin/payments',
      admin: true,
    })),
    ...answers.map((m) => ({ sourceId: String(m._id),
      title: 'Поддержка ответила',
      text: preview(m),
      time: m.createdAt,
      readAt: m.readAt,
      href: '/support/' + m.ticketId,
    })),
    ...questions.map((m) => ({ sourceId: String(m._id),
      title: 'Сообщение клиента',
      senderId: senders.get(String(m.ticketId)),
      senderName: names.get(senders.get(String(m.ticketId))!),
      text: preview(m),
      time: m.createdAt,
      readAt: m.readAt,
      href: '/admin/support/' + m.ticketId,
      admin: true,
    })),
    ...users.map((u) => ({ sourceId: String(u._id),
      title: 'Новая регистрация',
      text: [u.fio || 'Пользователь ХАБ', u.city].filter(Boolean).join(' · '),
      time: u.createdAt,
      href: '/admin/users/' + u.telegramId,
      admin: true,
    })),
  ]
    .filter((i) => i.time && i.time <= at)
    .map(item => {
      const { sourceId, ...notice } = item
      const id = createHash('sha256').update([sourceId, item.time.getTime(), item.title].join('/')).digest('hex').slice(0, 32)
      return { ...notice, id }
    })
    .filter(item => 'inviteCode' in item || !hidden.has(item.id))
    .sort((a, b) => b.time.getTime() - a.time.getTime())
    .map((i) => ({ ...i, unread: 'inviteCode' in i || (!('readAt' in i && i.readAt) && (!seen || i.time > seen)) }))
  return { at, items, pendingPayments, newSupport, openSupport: mine.length }
}
