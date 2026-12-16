import { notifyDevices } from '../services/webPush.js'
import mongoose from 'mongoose'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { SupportMessageModel } from '../models/SupportMessage.js'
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
      author: Number,
    },
    { timestamps: true },
  ),
)
const Read = mongoose.model(
  'HubInbox',
  new mongoose.Schema({ uid: { type: Number, unique: true }, seenAt: Date, adminSeenAt: Date }),
)
export async function publish(uid: number, body: { title?: unknown; text?: unknown }) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '',
    text = typeof body?.text === 'string' ? body.text.trim() : ''
  if (!title || title.length > 90 || !text || text.length > 1500)
    throw new WebError('Проверь заголовок и текст')
  await Announcement.create({ title, text, author: uid })
  void notifyDevices(null, title, '/?inbox=1').catch(() => console.warn('Push unavailable'))
  return { ok: true }
}
export async function markSeen(uid: number, at: unknown, crm = false) {
  const time = typeof at === 'string' ? Date.parse(at) : NaN
  if (!Number.isFinite(time) || time > Date.now()) throw new WebError('Проверь время уведомлений')
  await Read.updateOne({ uid }, { $max: { [crm ? 'adminSeenAt' : 'seenAt']: new Date(time) } }, { upsert: true })
  return { ok: true }
}
export async function inbox(uid: number, access: ResolvedAdminAccess | null, crm = false) {
  const at = new Date()
  const permissions = crm ? access?.permissions || [] : []
  const mine = crm && !permissions.includes('support.view') ? [] :
    (await SupportTicketModel.find(crm ? { status: 'open' } : { userId: uid }).select('_id').lean()).map(ticket => ticket._id)
  const [
    read,
    news,
    personal,
    admin,
    answers,
    questions,
    users,
    pendingPayments,
    unreadSupport,
  ] = await Promise.all([
    Read.findOne({ uid }).lean(),
    crm ? [] : Announcement.find().sort({ _id: -1 }).limit(8).lean(),
    crm ? [] : PaymentModel.find({ userId: uid })
      .select('status productId updatedAt')
      .sort({ updatedAt: -1 })
      .limit(8)
      .lean(),
    permissions.includes('payments.view')
      ? PaymentModel.find({ status: 'pending' })
          .select('createdAt productId')
          .sort({ _id: -1 })
          .limit(8)
          .lean()
      : [],
    crm ? [] : SupportMessageModel.find({ ticketId: { $in: mine }, senderType: 'admin' })
      .sort({ _id: -1 })
      .limit(6)
      .select('createdAt ticketId readAt')
      .lean(),
    permissions.includes('support.view')
      ? SupportMessageModel.find({ ticketId: { $in: mine }, senderType: 'user' })
          .sort({ _id: -1 })
          .limit(8)
          .select('createdAt ticketId readAt')
          .lean()
      : [],
    permissions.includes('users.view')
      ? UserModel.find({ reg: 'done' }).select('createdAt fio').sort({ _id: -1 }).limit(4).lean()
      : [],
    permissions.includes('payments.view') ? PaymentModel.countDocuments({ status: 'pending' }) : 0,
    mine.length ? SupportMessageModel.countDocuments({
      ticketId: { $in: mine }, senderType: crm ? 'user' : 'admin', readAt: null,
    }) : 0,
  ])
  const seen = crm ? read?.adminSeenAt : read?.seenAt
  const items = [
    ...news.map((n) => ({ title: n.title, text: n.text, time: n.createdAt })),
    ...personal.map((p) => ({
      paymentStatus: p.status,
      title: {
        accepted: 'Платёж принят',
        rejected: 'Платёж отклонён',
        pending: 'Чек на проверке',
        processing: 'Платёж обрабатывается',
      }[p.status],
      text: getProduct(p.productId)?.name || 'Заказ ХАБ',
      product: p.productId,
      time: p.updatedAt,
      href: '/payments',
    })),
    ...admin.map((p) => ({
      title: 'Новый чек',
      paymentStatus: 'pending',
      text: getProduct(p.productId)?.name || 'Заказ ХАБ',
      product: p.productId,
      time: p.createdAt,
      href: '/admin/payments',
      admin: true,
    })),
    ...answers.map((m) => ({
      title: 'Поддержка ответила',
      text: 'Перейти в диалог',
      time: m.createdAt,
      readAt: m.readAt,
      href: '/support/' + m.ticketId,
    })),
    ...questions.map((m) => ({
      title: 'Сообщение клиента',
      text: 'Открыть обращение',
      time: m.createdAt,
      readAt: m.readAt,
      href: '/admin/support/' + m.ticketId,
      admin: true,
    })),
    ...users.map((u) => ({
      title: 'Новая регистрация',
      text: u.fio || 'Пользователь ХАБ',
      time: u.createdAt,
      href: '/admin/users',
      admin: true,
    })),
  ]
    .filter((i) => i.time && i.time <= at)
    .sort((a, b) => b.time.getTime() - a.time.getTime())
    .map((i) => ({ ...i, unread: !('readAt' in i && i.readAt) && (!seen || i.time > seen) }))
  return { at, items, pendingPayments, unreadSupport }
}
