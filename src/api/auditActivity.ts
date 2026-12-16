import { AuditLogModel, AUDIT_ACTOR_TYPES, type AUDIT_LOG_TYPES } from '../models/AuditLog.js'
import { reportPeriod } from './analytics.js'
import { WebError } from './client.js'

const hour = 3600000
const day = 24 * hour
type Actor = typeof AUDIT_ACTOR_TYPES[number]
type Entry = { _id: { index: number; actor: Actor; failed: boolean }; count: number }
type Filter = { type: { $in: (typeof AUDIT_LOG_TYPES[number])[] } }

export async function auditActivity(query: Filter, params: URLSearchParams) {
  const period = reportPeriod(params)
  if (period.all) {
    const first = await AuditLogModel.findOne(query).sort({ createdAt: 1 }).select('createdAt').lean()
    const date = first?.createdAt ?? new Date()
    period.from = new Date(date.getTime() + 3 * hour).toISOString().slice(0, 10)
    period.range.$gte = new Date(period.from + 'T00:00:00+03:00')
  }
  const start = period.range.$gte.getTime()
  const end = period.range.$lt.getTime()
  const step = end - start === day ? hour : Math.ceil((end - start) / (31 * day)) * day
  const rows = await AuditLogModel.aggregate<Entry>([
    { $match: { ...query, createdAt: period.range } },
    { $group: {
      _id: {
        index: { $floor: { $divide: [{ $subtract: ['$createdAt', period.range.$gte] }, step] } },
        actor: '$actorType',
        failed: { $regexMatch: { input: '$type', regex: 'failed' } },
      },
      count: { $sum: 1 },
    } },
  ])
  const trend = Array.from({ length: Math.ceil((end - start) / step) }, (_, index) => ({
    start: start + index * step, end: Math.min(start + (index + 1) * step, end),
    user: 0, admin: 0, system: 0, total: 0,
  }))
  const counts = { user: 0, admin: 0, system: 0, total: 0, failed: 0 }
  for (const { _id: { index, actor, failed }, count } of rows) {
    trend[index][actor] += count
    trend[index].total += count
    counts[actor] += count
    counts.total += count
    if (failed) counts.failed += count
  }
  const actor = AUDIT_ACTOR_TYPES.find(value => value === params.get('actor'))
  if (params.get('actor') && !actor) throw new WebError('Проверь источник события')
  const point = trend.find(item => String(item.start) === params.get('slot'))
  const range = point ? { $gte: new Date(point.start), $lt: new Date(point.end) } : period.range
  return {
    activity: { from: period.from, to: period.to, today: period.today, counts, trend },
    total: (point ?? counts)[actor ?? 'total'],
    filter: { createdAt: range, ...(actor && { actorType: actor }) },
  }
}
