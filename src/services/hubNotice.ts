import mongoose from 'mongoose'
import type { AuditLogRecord } from '../models/AuditLog.js'
import { notifyDevices, pushKey } from './webPush.js'

const schema = new mongoose.Schema({
  _id: { type: String, required: true },
  uid: { type: Number, required: true },
  title: { type: String, required: true },
  text: { type: String, required: true },
  href: { type: String, required: true },
  createdAt: { type: Date, required: true },
})
schema.index({ uid: 1, createdAt: -1 })
export const HubNotice = mongoose.model('HubNotice', schema)

export function push(uid: number | number[], title: string, href: string) {
  void notifyDevices(uid, title, href).catch(() => console.warn('Push unavailable'))
}

// A retry of the same event must not notify a device twice.
export async function personalNotice(event: string, recipients: number[], title: string, text: string, href: string) {
  const people = [...new Set(recipients)]
  if (!people.length) return
  const createdAt = new Date()
  const result = await HubNotice.bulkWrite(people.map(uid => ({ updateOne: {
    filter: { _id: event + ':' + uid },
    update: { $setOnInsert: { uid, title, text, href, createdAt } },
    upsert: true,
  } })))
  const added = Object.keys(result.upsertedIds).map(index => people[Number(index)])
  if (added.length) push(added, title, href)
}

export async function teamEvent(log: AuditLogRecord & { id: string }) {
  const { type, metadata, targetUserId: uid, targetTeamId: id } = log
  if (type === 'payment.receipt_submitted' && pushKey) {
    const { listAdminAccess } = await import('./adminAccess.service.js')
    const staff = (await listAdminAccess()).filter(a => a.active && a.permissions.includes('payments.view') && a.telegramId !== log.actorTelegramId)
    if (staff.length) push(staff.map(a => a.telegramId), 'Новый чек на проверку', '/admin/payments')
    return
  }
  if (!uid || !id) return
  const href = '/teams/' + id
  const name = String(metadata.teamName || 'Команда ХАБ')
  if (type === 'team.member_added') {
    const owner = Number(metadata.teamOwnerTelegramId)
    await personalNotice(log.id, [uid], 'Ты в команде «' + name + '»', 'Открыть команду', href)
    if (owner && owner !== uid) await personalNotice(log.id, [owner], 'Новый участник в команде «' + name + '»',
      String(metadata.targetUserFio || metadata.targetUserUsername || 'Открыть команду'), href)
  }
  if ((type === 'subscription.activated' || type === 'subscription.renewed') && !log.targetPaymentId) {
    await personalNotice(log.id, [uid], type === 'subscription.activated' ? 'Подписка активирована' : 'Подписка продлена',
      [name, metadata.productName || metadata.productId].filter(Boolean).join(' · '), href)
  }
}
