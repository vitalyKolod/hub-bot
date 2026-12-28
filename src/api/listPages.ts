import { WebError } from './client.js'
import { PRODUCTS } from '../config/products.js'
import { PaymentModel, PAYMENT_STATUSES } from '../models/Payment.js'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { UserModel } from '../models/User.js'
import { TeamModel } from '../models/Team.js'
import { SUPPORT_CATEGORIES, SUPPORT_ISSUES, type SupportCategory } from '../services/supportContext.js'
import type { ResolvedAdminAccess } from '../services/adminAccess.service.js'
import { serializePayment } from './serializers.js'
import { paymentPeople } from './crm.js'

const size = 15
function filters(params: URLSearchParams) {
  const page = Math.min(100000, Math.max(0, parseInt(params.get('page') || '', 10) || 0))
  const text = (params.get('q') || '').trim().replace(/^@/, '').slice(0, 80)
  return { page, status: params.get('status'), text, regex: new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i') }
}

async function matchingPeople(regex: RegExp, admin?: ResolvedAdminAccess, permission: 'users.view' | 'support.view' = 'users.view') {
  if (!admin?.permissions.includes(permission)) return []
  return UserModel.distinct('telegramId', { $or: [{ fio: regex }, { username: regex }] })
}
const includesId = (field: string, regex: RegExp) =>
  ({ $expr: { $regexMatch: { input: { $toString: '$' + field }, regex } } })

export async function paymentPage(params: URLSearchParams, uid: number, admin?: ResolvedAdminAccess) {
  const { page, status, text, regex } = filters(params)
  const showTeams = admin?.permissions.includes('teams.view')
  const [people, teams] = text ? await Promise.all([
    matchingPeople(regex, admin),
    showTeams ? TeamModel.distinct('_id', { name: regex }) : [],
  ]) : [[], []]
  const target = params.get('focus')
  const paymentStatus = PAYMENT_STATUSES.find(value => value === status)
  const conditions = {
    ...(!admin && { userId: uid }),
    ...(target && /^[a-f0-9]{24}$/i.test(target) && { _id: target }),
    ...(paymentStatus && { status: paymentStatus }),
    ...(text && { $or: [
      { productId: { $in: Object.keys(PRODUCTS).filter(id => regex.test(PRODUCTS[id].name)) } },
      { teamId: regex }, { teamId: { $in: teams.map(String) } },
      { userId: { $in: people } }, includesId('_id', regex), includesId('userId', regex),
    ] }),
  }
  const prioritize = admin && !conditions.status
  const totalQuery = PaymentModel.countDocuments(conditions)
  const pending = prioritize ? await PaymentModel.countDocuments({ ...conditions, status: 'pending' }) : 0
  const skip = page * size
  const read = (offset: number, limit: number, extra: object = {}) =>
    PaymentModel.find({ ...conditions, ...extra }).sort({ createdAt: -1, _id: -1 }).skip(offset).limit(limit).lean()
  const first = Math.max(0, Math.min(size, pending - skip))
  const [total, priority, rest] = await Promise.all([
    totalQuery,
    first ? read(skip, first, { status: 'pending' }) : [],
    first < size ? read(Math.max(0, skip - pending), size - first, prioritize ? { status: { $ne: 'pending' } } : {}) : [],
  ])
  const rows = [...priority, ...rest]
  const [profiles, names] = await Promise.all([
    admin?.permissions.includes('users.view') ? paymentPeople(rows.map(p => p.userId)) : null,
    showTeams ? TeamModel.find({ _id: { $in: rows.map(p => p.teamId).filter(id => /^[a-f0-9]{24}$/i.test(id)) } }).select('name').lean() : [],
  ])
  const byId = new Map(names.map(t => [String(t._id), t.name]))
  return { total, size, items: rows.map(p => ({
    ...serializePayment(p), person: profiles?.get(p.userId), teamName: byId.get(p.teamId),
  })) }
}

export async function ticketPage(params: URLSearchParams, uid: number, admin?: ResolvedAdminAccess) {
  const { page, status, text, regex } = filters(params)
  const requestedCategory = params.get('category')
  const topics = Object.keys(SUPPORT_CATEGORIES) as SupportCategory[]
  const category = topics.find(key => key === requestedCategory)
  if (requestedCategory && requestedCategory !== 'all' && requestedCategory !== 'uncategorized' && !category)
    throw new WebError('Неизвестная категория обращения')
  const filter = {
    ...(!admin && { userId: uid }),
    ...(status === 'closed' || status === 'open' ? { status } as const : {}),
    ...((category || requestedCategory === 'uncategorized') && { 'metadata.category': category ?? null }),
    ...(text && { $or: [
      { userId: { $in: await matchingPeople(regex, admin, 'support.view') } }, includesId('userId', regex),
      ...(regex.test('Обращение') ? [{ 'metadata.category': null }] : []),
      ...topics.map(key => ({
        'metadata.category': key,
        ...(!regex.test(SUPPORT_CATEGORIES[key]) && {
          'metadata.subcategory': { $in: Object.entries(SUPPORT_ISSUES[key]).filter(([, label]) => regex.test(label)).map(([id]) => id) },
        }),
      })),
    ] }),
  }
  const [tickets, total, open] = await Promise.all([
    SupportTicketModel.find(filter).sort({ updatedAt: -1, _id: -1 }).skip(page * size).limit(size),
    SupportTicketModel.countDocuments(filter),
    admin ? null : SupportTicketModel.exists({ userId: uid, status: 'open' }),
  ])
  return { tickets, total, size, openId: open?._id }
}
