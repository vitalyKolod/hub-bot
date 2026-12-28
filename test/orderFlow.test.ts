import { paymentMethods, SettingsModel } from '../src/services/paymentMethods.js'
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
  t.mock.method(SettingsModel, 'findById', () => ({ lean: async () => ({ items: [{ kind: 'mir' }] }) }))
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
  let stored: Awaited<ReturnType<typeof paymentMethods>> | null = null
  t.mock.method(SettingsModel, 'findById', () => ({ lean: async () => stored }))
  const api = new Api('123456:local-test')
  Object.assign(process.env, {
    BOT_TOKEN: api.token,
    ADMIN_ID: '42',
    PAYMENT_CARD: 'test',
    PAYMENT_SBP: 'test',
    PAYMENT_RECEIVER_NAME: 'test',
  })
  const settings = await paymentMethods()
  const icon = 'data:image/png;base64,test'
  Object.assign(settings.items.find(item => item.id === 'trc20')!, { icon, zoom: 115 })
  stored = settings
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
  assert.deepEqual(state.order?.methodIcons?.trc20, { icon, zoom: 115 })
  await advance('trc20', 'crypto_payment')
  assert.equal(state.order?.transfer?.icon, icon)
  assert.equal(state.order?.transfer?.zoom, 115)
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

test('checkout uses edited payment destinations and does not fall back after removal', async (t) => {
  const { changeMethods } = await import('../src/services/paymentMethods.js')
  const settings = { _id: 'checkout', revision: 1, items: [
    { kind: 'sbp' as const, id: 'bank', name: 'Банк', receiver: 'Тест', details: '+79990000000' },
  ] }
  const card = { kind: 'mastercard', name: 'Банк', receiver: 'Получатель', details: '5555555555554444', revision: 1 }
  const items = changeMethods(settings, card)
  const updated = changeMethods({ ...settings, items }, { ...card, id: items[1].id, details: '5555555555551234' })
  assert.throws(() => changeMethods(settings, { ...card, revision: 0 }), /изменился/)
  assert.throws(() => changeMethods(settings, { ...card, details: '123' }), /цифр/)
  const state = { ...settings, items: updated }
  t.mock.method(SettingsModel, 'findById', () => ({ lean: async () => state }))
  const { rubPaymentScreen } = await import('../src/screens/rub-payment.js')
  const params = { product: 'cmg', rubType: 'card', rubCardType: 'mastercard', rubBank: items[1].id }
  const payment = await rubPaymentScreen(1, params)
  assert.equal(payment.order?.transfer?.details, '5555 5555 5555 1234')
  assert.equal(payment.order?.transfer?.receiver, card.receiver)
  state.items = changeMethods(state, { ...card, id: items[1].id, remove: true })
  assert.equal((await rubPaymentScreen(1, params)).order, undefined)
  assert.equal(state.items[0].details, '+79990000000')
})

test('same bank requires a decision for each rail and preserves the selected destination on replacement', async () => {
  const { changeMethods } = await import('../src/services/paymentMethods.js')
  const bank = { kind: 'sbp' as const, id: 'existing', name: 'Т-Банк', receiver: 'Тест', details: '+79991234567' }
  const state = { _id: 'checkout', revision: 1, items: [bank] }
  const next = { revision: 1, kind: 'sbp', receiver: 'Тест', name: ' т банк ', details: '8 (900) 123-45-67' }
  assert.throws(() => changeMethods(state, next), /уже добавлен/)
  assert.equal(changeMethods(state, { ...next, addAnother: true }).length, 2)
  assert.throws(() => changeMethods(state, { ...next, addAnother: true, details: bank.details }), /уже есть/)
  assert.deepEqual(changeMethods(state, { ...next, id: bank.id, name: bank.name }), [{ ...bank, details: '+79001234567' }])
  assert.equal(changeMethods(state, { ...next, kind: 'mir', details: '2200000000000000' }).length, 2)
  assert.throws(() => changeMethods(state, { ...next, id: bank.id, zoom: 300 }), /масштаб/)
})
