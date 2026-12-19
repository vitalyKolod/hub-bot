import { browserSessionUsers } from '../services/browserLogin.service.js'
import { searchPeople } from './people.js'
import { auditActivity } from './auditActivity.js'
import { getProduct } from '../config/products.js'
import { TEAM_PRODUCT_IDS } from '../constants/admin-panel.js'
import { UserModel } from '../models/User.js'
import { TeamModel } from '../models/Team.js'
import { PaymentModel } from '../models/Payment.js'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { AuditLogModel, AUDIT_LOG_TYPES } from '../models/AuditLog.js'
import { TYPE_LABELS } from '../services/auditLog.service.js'
import { canReadLogs, type ResolvedAdminAccess, type AdminPermission } from '../services/adminAccess.service.js'
import { WebError } from './client.js'
import { SupportMessageModel } from '../models/SupportMessage.js'
import { serializeSubscription, serializeSupportTicket, serializePayment } from './serializers.js'
import { listPayments } from '../services/payment.service.js'
import { ProPresenterVerificationModel } from '../models/ProPresenterVerification.js'
import { ProPresenterDeviceRequestModel } from '../models/ProPresenterDevice.js'
const profile = 'telegramId username fio city church createdAt reg'
const day = 86400000
const key = (when: Date) => new Date(when.getTime() + 3 * 3600000).toISOString().slice(0, 10)

export async function overview(access: ResolvedAdminAccess, summaryOnly = false) {
  const can = (p: AdminPermission) => access.permissions.includes(p)
  const now = Date.now(),
    since = new Date(key(new Date(now - 13 * day)) + 'T00:00:00+03:00')
  const [users, teams, pending, chats, checks, people, orders] = await Promise.all([
    can('users.view') ? UserModel.countDocuments({ reg: 'done' }) : null,
    can('teams.view') ? TeamModel.countDocuments() : null,
    can('payments.view') ? PaymentModel.countDocuments({ status: 'pending' }) : null,
    can('support.view') ? SupportTicketModel.countDocuments({ status: 'open' }) : null,
    can('requests.view') || can('streams.view')
      ? Promise.all([
          can('requests.view') ? ProPresenterDeviceRequestModel.countDocuments({ status: 'pending' }) : 0,
          can('streams.view') ? ProPresenterVerificationModel.countDocuments({ status: 'pending' }) : 0,
        ]).then(([devices, streams]) => devices + streams)
      : null,
    !summaryOnly && can('users.view')
      ? UserModel.find({ reg: 'done', createdAt: { $gte: since } })
          .select('createdAt')
          .lean()
      : [],
    !summaryOnly && can('payments.view')
      ? PaymentModel.find({ createdAt: { $gte: since } })
          .select('createdAt')
          .lean()
      : [],
  ])
  if (summaryOnly) return { users, teams, pending, chats, checks }
  const trend = Array.from({ length: 14 }, (_, i) => ({
    date: key(new Date(since.getTime() + day * i)),
    users: 0,
    orders: 0,
  }))
  for (const [kind, docs] of [
    ['users', people],
    ['orders', orders],
  ] as const)
    for (const d of docs) {
      const point = trend[Math.floor((d.createdAt.getTime() - since.getTime()) / day)]
      if (point) point[kind]++
    }
  return { users, teams, pending, chats, checks, trend }
}
export async function peopleMap(ids: number[]) {
  const people = await UserModel.find({ telegramId: { $in: [...new Set(ids)] } })
    .select(profile)
    .lean()
  return new Map(people.map((p) => [p.telegramId, p]))
}
export async function paymentRows(access: ResolvedAdminAccess) {
  const payments = await listPayments()
  const [profiles, teams] = await Promise.all([
    access.permissions.includes('users.view') ? peopleMap(payments.map((p) => p.userId)) : null,
    access.permissions.includes('teams.view')
      ? TeamModel.find({
          _id: { $in: payments.map((p) => p.teamId).filter((id) => /^[0-9a-f]{24}$/i.test(id)) },
        }).select('name')
      : [],
  ])
  const names = new Map(teams.map((t) => [String(t._id), t.name]))
  return payments.map((p) => ({
    ...serializePayment(p),
    person: profiles?.get(p.userId),
    teamName: names.get(p.teamId),
  }))
}
export async function directory(access: ResolvedAdminAccess, params: URLSearchParams) {
  const kind = params.get('kind'),
    page = Math.max(0, Math.min(100000, Number.parseInt(params.get('page') || '0', 10) || 0))
  const filter = params.get('group')
  const term = (params.get('q') || '').trim().replace(/^@/, '').slice(0, 80)
  const regex = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
  const size = 15,
    skip = page * size
  const numeric = /^\d{1,15}$/.test(term) ? Number(term) : null
  if (kind === 'candidates' && (access.permissions.includes('admins.manage') || access.permissions.includes('yandex.manage'))) {
    return searchPeople(term)
  }
  if (kind === 'users' && access.permissions.includes('users.view')) {
    const membership = filter === 'with' || filter === 'without'
      ? await TeamModel.aggregate<{ _id: number }>([
          { $project: { ids: { $setUnion: [['$ownerId'], { $map: {
            input: { $filter: { input: '$members', as: 'm', cond: { $eq: [{ $ifNull: ['$$m.status', 'active'] }, 'active'] } } },
            as: 'm', in: '$$m.telegramId',
          } }] } } },
          { $unwind: '$ids' }, { $group: { _id: '$ids' } },
        ]) : null
    const query = {
      reg: 'done' as const,
      ...(membership && { telegramId: { [filter === 'with' ? '$in' : '$nin']: membership.map(row => row._id) } }),
      ...(term
        ? {
            $or: [
              { fio: regex },
              { city: regex },
              { church: regex },
              { username: regex },
              ...(numeric ? [{ telegramId: numeric }] : []),
            ],
          }
        : {}),
    }
    const [items, total] = await Promise.all([
      UserModel.find(query).sort({ _id: -1 }).skip(skip).limit(size).select(profile + ' firstWebVisitAt').lean(),
      UserModel.countDocuments(query),
    ])
    // Older visits predate firstWebVisitAt. Only use evidence from authenticated cabinet actions.
    const missing = items.filter(user => !user.firstWebVisitAt).map(user => user.telegramId)
    const [sessions, activity] = missing.length ? await Promise.all([
      browserSessionUsers(missing),
      UserModel.distinct('telegramId', {
        telegramId: { $in: missing },
        $or: [
          ...['sidebar', 'crmSidebar', 'shortcuts', 'crmShortcuts', 'completedLessons', 'favoritePacks']
            .map(field => ({ [field + '.0']: { $exists: true } })),
          { 'featureVotes.library': { $type: 'bool' } },
          { 'featureVotes.learning': { $type: 'bool' } },
          { 'featureVotes.forum': { $type: 'bool' } },
        ],
      }),
    ]) : [[], []]
    const visited = new Set([...sessions, ...activity])
    return {
      items: items.map(user => ({ ...user, hasWebVisit: !!user.firstWebVisitAt || visited.has(user.telegramId) })),
      total, size,
    }
  }
  const streamSearch = kind === 'streamTeams' && access.permissions.includes('streams.assign') &&
    access.permissions.includes('streams.view')
  if (streamSearch || (kind === 'teams' && access.permissions.includes('teams.view'))) {
    const search = term
      ? {
          $or: [
            { name: regex },
            ...(/^[a-f0-9]{24}$/i.test(term) ? [{ _id: term }] : []),
            ...(numeric ? [{ ownerId: numeric }] : []),
          ],
        }
      : {}
    if (streamSearch) {
      const teams = await TeamModel.find(search).sort({ name: 1, _id: 1 }).skip(skip).limit(size + 1)
        .select('name ownerId subscriptions.propresenter.status subscriptions.propresenter.meta.flowNumber')
      const owners = access.permissions.includes('users.view') ? await peopleMap(teams.map(t => t.ownerId)) : null
      return {
        more: teams.length > size,
        items: teams.slice(0, size).map(team => {
          const sub = team.subscriptions.get('propresenter')
          return {
            id: team.id, name: team.name, owner: owners?.get(team.ownerId)?.fio,
            flow: sub?.status === 'active' ? Number(sub.meta?.flowNumber) || undefined : undefined,
          }
        }),
      }
    }
    const now = new Date()
    const active = TEAM_PRODUCT_IDS.map(id => ({
      ['subscriptions.' + id + '.status']: 'active',
      ['subscriptions.' + id + '.expiresAt']: { $gt: now },
    }))
    const query = filter === 'active' ? { $and: [search, { $or: active }] } :
      filter === 'empty' ? { ...search, $nor: active } : search
    const [teams, total] = await Promise.all([
      TeamModel.find(query)
        .sort({ _id: -1 })
        .skip(skip)
        .limit(size)
        .select('name members ownerId createdAt subscriptions'),
      TeamModel.countDocuments(query),
    ])
    const previews = teams.map(t => t.members.slice(0, 5).map(m => m.telegramId))
    const people = access.permissions.includes('users.view')
      ? await peopleMap(teams.flatMap((t, i) => [t.ownerId, ...previews[i]]))
      : null
    return {
      size,
      total,
      items: teams.map((t, i) => ({
        id: t.id,
        name: t.name,
        createdAt: t.createdAt,
        ownerId: t.ownerId,
        owner: people?.get(t.ownerId)?.fio,
        count: t.members.length,
        memberPreview: previews[i].flatMap(id => {
          const person = people?.get(id)
          return person ? [{ id, name: person.fio || person.username || 'Участник' }] : []
        }),
        products: [...t.subscriptions.entries()]
          .filter(([, s]) => s.status === 'active' && s.expiresAt && s.expiresAt.getTime() > Date.now())
          .map(([p]) => p),
      })),
    }
  }
  if (kind === 'logs' && canReadLogs(access)) {
    const group = params.get('group') || ''
    const allowed = AUDIT_LOG_TYPES.filter(
      (t) => !group || t.startsWith(group + '.') || (group === 'errors' && t.includes('failed')),
    )
    const query = {
      type: { $in: allowed },
      ...(term
        ? {
            $or: [
              { type: { $in: allowed.filter((t) => regex.test(TYPE_LABELS[t].title)) } },
              { targetTeamId: term },
              { targetPaymentId: term },
              ...(numeric ? [{ actorTelegramId: numeric }, { targetUserId: numeric }] : []),
            ],
          }
        : {}),
    }
    const stats = params.has('days') || params.has('from') ? await auditActivity(query, params) : null
    const [logs, total] = await Promise.all([
      AuditLogModel.find({ ...query, ...stats?.filter }).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(size).select('-metadata').lean(),
      stats?.total ?? AuditLogModel.countDocuments(query),
    ])
    const names = await peopleMap(logs.flatMap((l) => [l.actorTelegramId || 0, l.targetUserId || 0]))
    return {
      size,
      total,
      activity: stats?.activity,
      items: logs.map((l) => ({
        ...l,
        title: TYPE_LABELS[l.type].title,
        actor: names.get(l.actorTelegramId || 0)?.fio,
        target: names.get(l.targetUserId || 0)?.fio,
      })),
    }
  }
  throw new WebError('Недостаточно прав', 403)
}

async function earlierTickets(ticketId: string, permissions: readonly AdminPermission[]) {
  if (!permissions.includes('support.view')) throw new WebError('Недостаточно прав', 403)
  const ticket = await SupportTicketModel.findById(ticketId).select('userId createdAt').lean()
  if (!ticket) throw new WebError('Обращение не найдено', 404)
  return { userId: ticket.userId, createdAt: { $lt: ticket.createdAt } }
}

export async function supportHistory(ticketId: string, permissions: readonly AdminPermission[]) {
  const filter = await earlierTickets(ticketId, permissions)
  const tickets = await SupportTicketModel.find(filter).sort({ createdAt: -1 })
    .select('metadata status createdAt updatedAt closedBy closedAt').lean()
  return tickets.map(serializeSupportTicket)
}

async function previousTicket(filter: Awaited<ReturnType<typeof earlierTickets>>) {
  const ticket = await SupportTicketModel.findOne(filter)
    .sort({ createdAt: -1 }).lean()
  if (!ticket) return null
  const first = await SupportMessageModel.findOne({ ticketId: ticket._id, senderType: 'user', text: /\S/ })
    .sort({ createdAt: 1 }).select('text').lean()
  return { ...serializeSupportTicket(ticket), preview: first?.text?.slice(0, 180) }
}

async function supportTeams(userId: number) {
  const teams = await TeamModel.find({
    $or: [{ ownerId: userId }, { members: { $elemMatch: { telegramId: userId, status: 'active' } } }],
  }).select('name ownerId members subscriptions')
  const rows = teams.map(team => ({
    team,
    ids: [...new Set([team.ownerId, ...team.members.filter(m => m.status === 'active').map(m => m.telegramId)])],
  }))
  const people = await peopleMap(rows.flatMap(row => row.ids))
  return rows.map(({ team, ids }) => ({
    id: team.id,
    name: team.name,
    count: ids.length,
    members: ids.map(id => ({
      id, name: people.get(id)?.fio || people.get(id)?.username || 'ID ' + id, owner: team.ownerId === id,
    })),
    subscriptions: Array.from(team.subscriptions ?? [], ([id, sub]) => serializeSubscription(id, sub))
      .filter(sub => sub.status === 'active')
      .map(({ productId, productName, expiresAt }) => ({ productId, productName, expiresAt })),
  }))
}

export async function supportContext(ticketId: string, permissions: readonly AdminPermission[]) {
  const filter = await earlierTickets(ticketId, permissions)
  const { userId } = filter
  const [previous, historyCount, teams, payments] = await Promise.all([
    previousTicket(filter),
    SupportTicketModel.countDocuments(filter),
    supportTeams(userId),
    PaymentModel.find({ userId, status: 'accepted' }).sort({ acceptedAt: -1 }).limit(3)
      .select('productId amount currency acceptedAt createdAt operation').lean(),
  ])
  return {
    previous, historyCount, teams,
    purchases: payments.map(p => ({
      id: String(p._id), productId: p.productId, productName: getProduct(p.productId)?.name || p.productId,
      amount: p.amount, currency: p.currency, date: p.acceptedAt || p.createdAt, renewal: p.operation === 'renewal',
    })),
  }
}
