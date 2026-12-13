import assert from 'node:assert/strict'
import test from 'node:test'
import { analytics, reportDetails, reportPeriod } from '../src/api/analytics.js'
import { AuditLogModel } from '../src/models/AuditLog.js'
import { UserModel } from '../src/models/User.js'
import { PaymentModel } from '../src/models/Payment.js'
import type { ResolvedAdminAccess } from '../src/services/adminAccess.service.js'

const dates = 'from=2025-01-03&to=2025-01-04'
const params = new URLSearchParams(dates)
const at = new Date('2025-01-03T21:00:00Z')
const admin: ResolvedAdminAccess = {
  telegramId: 10101, active: true, bootstrap: false, role: 'admin', permissions: ['payments.view'],
}
function results(rows: unknown[]) {
  return {
    select() { return this },
    sort() { return this },
    lean: async () => rows,
  }
}

test('reports include both dates in Moscow and reject impossible, reversed or future dates', () => {
  const now = Date.parse('2025-01-04T22:15:00Z')
  const period = reportPeriod(params, now)
  assert.equal(period.today, '2025-01-05')
  assert.equal(period.range.$gte.toISOString(), '2025-01-02T21:00:00.000Z')
  assert.equal(period.range.$lt.toISOString(), '2025-01-04T21:00:00.000Z')
  assert.equal(reportPeriod(new URLSearchParams('days=7'), now).from, '2024-12-30')
  for (const invalid of ['days=0', 'from=2024-02-31&to=2024-03-01', 'from=2025-01-04&to=2025-01-03',
    'from=2025-01-06&to=2025-01-06', 'to=2025-01-01'])
    assert.throws(() => reportPeriod(new URLSearchParams(invalid), now))
})

test('starts and confirmed registrations are independent, including the first day after midnight', async (t) => {
  const people: ResolvedAdminAccess = { ...admin, permissions: ['users.view'] }
  const { range } = reportPeriod(params)
  t.mock.method(UserModel, 'find', (filter: unknown) => {
    assert.deepEqual(filter, { firstStartLoggedAt: range })
    return results([{ telegramId: 7, firstStartLoggedAt: range.$gte }])
  })
  t.mock.method(AuditLogModel, 'find', (filter: unknown) => {
    assert.deepEqual(filter, { type: 'user.registered', createdAt: range })
    return results([{ targetUserId: 7, createdAt: at }, { actorTelegramId: 7, createdAt: at }])
  })
  const data = await analytics(people, params)
  assert.equal(data.payments, null)
  assert.deepEqual(data.audience?.trend.map((p) => [p.starts, p.registrations]), [[1, 0], [0, 1]])
  await assert.rejects(reportDetails(people, new URLSearchParams(dates + '&kind=payers')), { status: 403 })
})

test('all time starts with the earliest visible event and keeps old payments in the breakdown', async (t) => {
  const all = new URLSearchParams('days=all')
  t.mock.method(PaymentModel, 'find', ({ acceptedAt }) => {
    assert.ok(acceptedAt.$gte <= at && acceptedAt.$lt > at)
    return results([{ userId: 7, acceptedAt: at, currency: 'rub', amount: 25 }])
  })
  const report = await analytics(admin, all)
  assert.equal(report.from, '2025-01-04')
  assert.equal(report.audience, null)
  assert.equal(report.payments?.rub, 2500)
  assert.equal((await reportDetails(admin, new URLSearchParams('days=all&kind=payments'))).total, 1)
})

test('accepted cart items share a receipt, distinct payers, currencies and method details stay separate', async (t) => {
  const base = { userId: 1, acceptedAt: at, paymentMethod: 'Рубли — СБП (Т-Банк)', currency: 'rub' }
  const cart = { ...base, telegramAdminMessageId: 17, receipt: { type: 'photo', telegramFileId: 'private-file' } }
  const orders = [
    { ...cart, _id: 1, cartItemId: 'item1', amount: 150.25 },
    { ...cart, _id: 2, cartItemId: 'item2', amount: 49.75 },
    { ...base, _id: 3, amount: 15, currency: 'usd', paymentMethod: 'Крипта (TRC20)' },
    { ...base, _id: 4, amount: 10, paymentMethod: 'Рубли — Карта МИР', userId: 2 },
  ]
  t.mock.method(PaymentModel, 'find', (filter: unknown) => {
    assert.deepEqual(filter, { status: 'accepted', acceptedAt: reportPeriod(params).range })
    return results(orders)
  })
  const profiles = t.mock.method(UserModel, 'find', () => results([{ telegramId: 1, fio: 'Тест' }]))
  const report = await analytics(admin, params)
  assert.equal(report.audience, null)
  assert.deepEqual(report.payments, {
    count: 3, payers: 2, rub: 21000, usd: 1500,
    methods: [{ name: 'СБП', count: 1 }, { name: 'Криптовалюта', count: 1 }, { name: 'Карта', count: 1 }],
  })
  const list = await reportDetails(admin, new URLSearchParams(dates + '&kind=payments&method=СБП'))
  assert.equal(list.total, 1)
  assert.equal(list.items[0].name, undefined)
  const first = list.items[0]
  assert.ok('payment' in first && first.payment)
  assert.equal(first.payment.id, '1')
  assert.equal(first.payment.amount, 200)
  assert.ok(!JSON.stringify(list).includes('private-file'))
  const history = await reportDetails(admin, new URLSearchParams(dates + '&kind=payments&payer=1'))
  assert.equal(history.total, 2)
  assert.ok(history.items.every(row => row.userId === 1))
  assert.equal(profiles.mock.callCount(), 0)
  await assert.rejects(reportDetails(admin, new URLSearchParams(dates + '&kind=starts')), { status: 403 })
  const payers = await reportDetails({ ...admin, permissions: ['payments.view', 'users.view'] },
    new URLSearchParams(dates + '&kind=payers'))
  assert.equal(payers.total, 2)
  assert.ok('count' in payers.items[0] && payers.items[0].count === 2)
  assert.equal('payment' in payers.items[0], false)
  assert.equal('payment' in payers.items[1], false)
  assert.equal(payers.items[0].name, 'Тест')
  assert.ok('method' in payers.items[0] && payers.items[0].method.includes('TRC20'))
})
