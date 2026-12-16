import test from 'node:test'
import assert from 'node:assert/strict'
import { Api } from 'grammy'
import { UserModel } from '../src/models/User.js'
import { PaymentModel } from '../src/models/Payment.js'
import { TeamInviteModel } from '../src/models/TeamInvite.js'
import { TeamModel } from '../src/models/Team.js'
import { ProductPriceModel } from '../src/models/ProductPrice.js'
import { auditLogService } from '../src/services/auditLog.service.js'
import { webFlow } from '../src/api/workflows.js'
import { getProduct } from '../src/config/products.js'
import { addVolunteerScreen } from '../src/screens/volunteer-add.js'
import { paymentScreen } from '../src/screens/payment.js'

test('one additional seat uses the current product price in Telegram and web without yearly billing', async (t) => {
  const product = getProduct('add_member')!
  const original = product.priceRub
  t.after(() => {
    product.priceRub = original
  })
  product.priceRub = 367
  const web = addVolunteerScreen(1, 'team')
  assert.equal(web.order?.rub, 367)
  assert.match(web.caption, /367 ₽/)
  const pay = await paymentScreen(1, null, { session: { payment: { product: 'add_member' } } })
  assert.equal(pay.order?.rub, 367)
  assert.match(pay.caption, /367/)
  assert.doesNotMatch(pay.caption, /в год/)
})

test('checkout follows the bot buttons, keeps the selected rail and returns from receipt without repeating checkout', async (t) => {
  const api = new Api('123456:local-test')
  Object.assign(process.env, {
    BOT_TOKEN: api.token,
    ADMIN_ID: '42',
    PAYMENT_CARD: 'test',
    PAYMENT_SBP: 'test',
    PAYMENT_RECEIVER_NAME: 'test',
  })
  const teamId = '507f1f77bcf86cd799439011'
  const owner = { id: 1234567, first_name: 'Test' }
  const team = {
    ownerId: owner.id,
    name: 'Test',
    members: [{ telegramId: 7, status: 'active' }],
    subscriptions: new Map([['cmg', { status: 'active', expiresAt: new Date(Date.now() + 86400000) }]]),
  }
  t.mock.method(TeamModel, 'findById', async () => team)
  t.mock.method(ProductPriceModel, 'find', () => ({ lean: async () => [] }))
  const recipient = { telegramId: 8, fio: 'Volunteer' }
  t.mock.method(UserModel, 'findOne', ({ telegramId }: { telegramId: number }) => ({
    select: () => ({ lean: async () => telegramId === recipient.telegramId ? recipient : null }),
  }))
  t.mock.method(TeamInviteModel, 'exists', async () => null)
  t.mock.method(PaymentModel, 'exists', async () => null)
  const audit = t.mock.method(auditLogService, 'createLog', async () => {})
  const begin = { entry: 'add_volunteer', teamId }
  await assert.rejects(webFlow(api, { ...owner, id: 7 }, begin), { status: 403 })
  let state = await webFlow(api, owner, begin)
  const advance = async (kind: string, screen: string) => {
    const button = state.buttons.find((b) => b.kind === kind)
    assert.ok(button, kind)
    const step = { token: state.token, action: button.index }
    if (button.pickRecipient) {
      await assert.rejects(webFlow(api, owner, step), /Выбери участника/)
    }
    state = await webFlow(api, owner, { ...step, recipient: button.pickRecipient ? recipient.telegramId : undefined })
    assert.equal(state.order?.screen, screen)
  }
  assert.equal(state.order?.screen, 'add_volunteer')
  await advance('pay_product', 'payment')
  await advance('crypto_method', 'crypto_method')
  await advance('trc20', 'crypto_payment')
  assert.match(state.order!.transfer!.method, /TRC20/)
  await advance('payment', 'payment')
  await advance('rub_methods', 'rub_methods')
  await advance('card', 'rub_card_methods')
  await advance('mir', 'rub_sbp_methods')
  assert.match(state.text, /КАРТУ МИР/)
  assert.doesNotMatch(state.text, /номеру телефона/)
  await advance('rub_card_methods', 'rub_card_methods')
  await advance('rub_methods', 'rub_methods')
  await advance('sbp', 'rub_sbp_methods')
  assert.deepEqual(
    state.buttons.slice(0, 3).map((b) => b.kind),
    ['tbank', 'ozon', 'alfa'],
  )
  await advance('ozon', 'rub_payment')
  assert.match(state.order!.transfer!.method, /СБП · Озон/)
  assert.ok(state.text.includes(state.order!.transfer!.details))
  await advance('paid', 'receipt')
  await advance('back', 'rub_payment')
  assert.match(state.order!.transfer!.method, /СБП · Озон/)
  await advance('back', 'rub_sbp_methods')
  assert.equal(state.order?.transfer, undefined)
  await advance('payment', 'payment')
  await advance('back', 'add_volunteer')
  assert.equal(audit.mock.callCount(), 1)
})
