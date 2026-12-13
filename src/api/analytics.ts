import { UserModel } from '../models/User.js'
import { AuditLogModel } from '../models/AuditLog.js'
import { PaymentModel } from '../models/Payment.js'
import type { ResolvedAdminAccess } from '../services/adminAccess.service.js'
import { serializePayment } from './serializers.js'
import { WebError } from './client.js'

const day = 86_400_000
const moscowDay = (ms: number) => new Date(ms + 3 * 3_600_000).toISOString().slice(0, 10)

export function reportPeriod(params: URLSearchParams, now = Date.now()) {
  const today = moscowDay(now)
  const custom = params.has('from') || params.has('to')
  const all = !custom && params.get('days') === 'all'
  const days = Number(params.get('days') ?? 14)
  if (!custom && !all && ![1, 7, 14, 30, 90].includes(days)) throw new WebError('Выбери период')
  const from = custom ? params.get('from') || '' : all ? moscowDay(0) : moscowDay(now - (days - 1) * day)
  const to = custom ? params.get('to') || '' : today
  function midnight(value: string) {
    const ms = Date.parse(value + 'T00:00:00+03:00')
    if (!/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(ms) || moscowDay(ms) !== value)
      throw new WebError('Проверь даты периода')
    return ms
  }
  const start = midnight(from)
  const end = midnight(to) + day
  if (start >= end || to > today) throw new WebError('Проверь даты периода')
  return { from, to, today, all, range: { $gte: new Date(start), $lt: new Date(end) } }
}

type Period = ReturnType<typeof reportPeriod>
type PersonEvent = { userId: number; at: Date }

async function audience(range: Period['range']) {
  const [people, logs] = await Promise.all([
    UserModel.find({ firstStartLoggedAt: range }).select('telegramId firstStartLoggedAt').lean(),
    AuditLogModel.find({ type: 'user.registered', createdAt: range })
      .select('targetUserId actorTelegramId createdAt').sort({ createdAt: 1 }).lean(),
  ])
  const starts = people.map((p) => ({ userId: p.telegramId, at: p.firstStartLoggedAt! }))
  const registered = new Map<number, PersonEvent>()
  for (const log of logs) {
    const userId = log.targetUserId ?? log.actorTelegramId
    if (userId && !registered.has(userId)) registered.set(userId, { userId, at: log.createdAt })
  }
  return { starts, registrations: [...registered.values()] }
}

function activity(period: Period, events: Awaited<ReturnType<typeof audience>>) {
  const start = period.range.$gte.getTime()
  const days = (period.range.$lt.getTime() - start) / day
  // Keep the chart readable for long custom ranges, without dropping any events.
  const step = Math.ceil(days / 60)
  const trend = Array.from({ length: Math.ceil(days / step) }, (_, i) => ({
    date: moscowDay(start + i * step * day),
    through: moscowDay(start + (Math.min((i + 1) * step, days) - 1) * day),
    starts: 0,
    registrations: 0,
  }))
  for (const key of ['starts', 'registrations'] as const)
    for (const event of events[key])
      trend[Math.floor((event.at.getTime() - start) / (step * day))][key]++
  return { starts: events.starts.length, registrations: events.registrations.length, trend }
}

function paymentGroup(method: string) {
  if (/сбп|sbp/i.test(method)) return 'СБП'
  if (/карт|card|мир/i.test(method)) return 'Карта'
  if (/крипт|crypto|usdt|trc20|erc20/i.test(method)) return 'Криптовалюта'
  return 'Другое'
}

type Receipt = Pick<ReturnType<typeof serializePayment>, 'id' | 'productName' | 'amount' | 'currency' | 'createdAt' | 'receipt'>
type PaymentRow = PersonEvent & {
  method: string; group: string; rub: number; usd: number
  payment?: Receipt
  count?: number
}
async function acceptedReceipts(range: Period['range'], details = false) {
  const payments = await PaymentModel.find({ status: 'accepted', acceptedAt: range })
    .select('userId acceptedAt amount currency paymentMethod cartItemId telegramAdminMessageId' +
      (details ? ' productId createdAt receipt' : ''))
    .sort({ acceptedAt: -1 }).lean()
  const receipts = new Map<string, PaymentRow>()
  for (const p of payments) {
    // One cart receipt has a payment record per product and a shared admin message.
    const key = p.cartItemId && p.telegramAdminMessageId
      ? p.userId + ':' + p.telegramAdminMessageId
      : String(p._id)
    const method = p.paymentMethod || 'Способ не указан'
    const row: PaymentRow = receipts.get(key) ?? {
      userId: p.userId, at: p.acceptedAt!, method, group: paymentGroup(method), rub: 0, usd: 0,
    }
    row[p.currency] += Math.round(p.amount * 100)
    if (details && p.receipt?.telegramFileId && !row.payment) {
      const { id, productName, currency, createdAt, receipt } = serializePayment(p)
      row.payment = { id, productName: p.cartItemId ? 'Корзина' : productName, currency, createdAt, receipt, amount: 0 }
    }
    if (row.payment) row.payment.amount = row[p.currency] / 100
    receipts.set(key, row)
  }
  return [...receipts.values()]
}

function money(receipts: PaymentRow[]) {
  const methods = new Map<string, number>()
  let rub = 0, usd = 0
  for (const r of receipts) {
    rub += r.rub
    usd += r.usd
    methods.set(r.group, (methods.get(r.group) ?? 0) + 1)
  }
  return {
    rub, usd, count: receipts.length, payers: new Set(receipts.map((r) => r.userId)).size,
    methods: Array.from(methods, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
  }
}

export async function analytics(access: ResolvedAdminAccess, params: URLSearchParams) {
  let period = reportPeriod(params)
  const [events, receipts] = await Promise.all([
    access.permissions.includes('users.view') ? audience(period.range) : null,
    access.permissions.includes('payments.view') ? acceptedReceipts(period.range) : null,
  ])
  if (period.all) {
    // Anchor the graph and drilldowns to the earliest event visible to this admin.
    let first = period.today
    for (const rows of [events?.starts, events?.registrations, receipts]) {
      for (const row of rows ?? []) {
        const date = moscowDay(row.at.getTime())
        if (date < first) first = date
      }
    }
    period = reportPeriod(new URLSearchParams({ from: first, to: period.to }))
  }
  return {
    from: period.from, to: period.to, today: period.today,
    audience: events ? activity(period, events) : null,
    payments: receipts ? money(receipts) : null,
  }
}

function byPayer(receipts: PaymentRow[]) {
  const people = new Map<number, PaymentRow>()
  for (const r of receipts) {
    const payer = people.get(r.userId)
    if (!payer) people.set(r.userId, { ...r, count: 1 })
    else {
      payer.count = (payer.count ?? 1) + 1
      delete payer.payment
      payer.rub += r.rub
      payer.usd += r.usd
      if (!payer.method.split(' · ').includes(r.method)) payer.method += ' · ' + r.method
    }
  }
  return [...people.values()]
}

export async function reportDetails(access: ResolvedAdminAccess, params: URLSearchParams) {
  const { range } = reportPeriod(params)
  const kind = params.get('kind')
  const canSeePeople = access.permissions.includes('users.view')
  let rows: (PersonEvent | PaymentRow)[]
  if ((kind === 'starts' || kind === 'registrations') && canSeePeople) {
    rows = (await audience(range))[kind].sort((a, b) => b.at.getTime() - a.at.getTime())
  } else if ((kind === 'payments' || kind === 'payers') && access.permissions.includes('payments.view')) {
    const group = params.get('method')
    const payer = params.get('payer')
    const receipts = await acceptedReceipts(range, true)
    rows = kind === 'payers' ? byPayer(receipts) : receipts.filter((r) =>
      (!group || group === r.group) && (!payer || String(r.userId) === payer))
  } else throw new WebError('Недостаточно прав', 403)
  const size = 15
  const offset = Math.max(0, Number.parseInt(params.get('page') ?? '0', 10) || 0) * size
  const page = rows.slice(offset, offset + size)
  const people = canSeePeople && page.length
    ? await UserModel.find({ telegramId: { $in: page.map((p) => p.userId) } })
        .select('telegramId fio username').lean()
    : []
  const names = new Map(people.map((p) => [p.telegramId, p]))
  return {
    total: rows.length, size,
    items: page.map((row) => {
      const person = names.get(row.userId)
      return { ...row, name: person?.fio, username: person?.username }
    }),
  }
}
