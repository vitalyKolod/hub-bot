import assert from 'node:assert/strict'
import test from 'node:test'
import { annualExpiry } from '../src/services/subscriptionDate.js'
import { activeSubscriptions, renewalSummary } from '../web/lib/renewals.js'
import type { Subscription } from '../web/lib/types.js'

const sub: Subscription = {
  productId: 'propresenter', productName: 'Pro Presenter', flowNumber: 1,
  status: 'active', daysLeft: 1, expiresAt: '2027-01-01T23:59:59.999Z',
  quote: [{ quantity: 2, flow: 1, rub: 9000, usdt: 90, opens: '2026-12-31T00:00:00Z' }],
}

test('annual access runs through the last UTC day without changing transaction time', () => {
  const paid = new Date('2026-01-01T02:13:59Z')
  assert.equal(annualExpiry(paid, 1).toISOString(), sub.expiresAt)
  assert.equal(paid.toISOString(), '2026-01-01T02:13:59.000Z')
  assert.equal(activeSubscriptions([sub], Date.parse('2026-12-31T23:59:59Z'))[0].daysLeft, 1)
  assert.equal(activeSubscriptions([sub], Date.parse('2027-01-01T23:59:59Z'))[0].daysLeft, 0)
  assert.equal(activeSubscriptions([sub], Date.parse('2027-01-02T00:00:00Z')).length, 0)
})

test('same-day ties preserve order, ignore inactive and never multiply a device total twice', () => {
  const other = { ...sub, productId: 'cmg', expiresAt: '2027-01-01T14:00:00Z',
    quote: [{ quantity: 1, flow: null, rub: 500, usdt: null, opens: null }] }
  const list = activeSubscriptions([{ ...sub, status: 'expired' }, { ...sub, expiresAt: '2027-02-01T00:00:00Z' }, sub, other], Date.parse('2026-12-31'))
  assert.deepEqual(list.map(s => s.productId), ['propresenter','cmg','propresenter'])
  assert.equal(renewalSummary([sub]).rub, 9000)
  assert.equal(renewalSummary([sub]).usdt, 90)
  assert.equal(renewalSummary(list.slice(0,2)).rub, 9500)
  assert.equal(renewalSummary(list.slice(0,2)).usdt, null)
})

test('checkout quotes USDT only with crypto enabled and selected devices', async () => {
  const { cryptoQuote } = await import('../src/services/cryptoQuote.js')
  assert.equal(cryptoQuote(false, 'cmg'), null)
  assert.equal(cryptoQuote(false, 'propresenter', { priceUsd: 45 }, 2), null)
  assert.equal(cryptoQuote(true, 'propresenter', { priceUsd: 45 }, 2), 90)
  assert.equal(cryptoQuote(true, 'propresenter', { priceUsd: 45 }, 0), null)
})
