import assert from 'node:assert/strict'
import test from 'node:test'
import { UserModel } from '../src/models/User.js'
import { TeamModel } from '../src/models/Team.js'
import { CartModel } from '../src/models/Cart.js'
import { PaymentModel } from '../src/models/Payment.js'
import { answerPaymentCallback, handleAdminAccept, handleReceiptUpload, paymentDecisionErrorText } from '../src/handlers/payment.handlers.js'
import { handleCartAccept } from '../src/handlers/cart.handlers.js'

test('receipt without payment data never reaches the admin group', async (t) => {
  t.mock.method(UserModel as any, 'findOne', async () => ({ fio: 'Owner' }))
  const replies: string[] = []
  let topics = 0
  const ctx: any = {
    from: { id: 10 }, session: { payment: null, waitingForReceipt: true },
    message: { photo: [{ file_id: 'receipt' }] },
    api: { createForumTopic: async () => { topics++ } },
    react: async () => {}, reply: async (text: string) => { replies.push(text) },
  }
  await handleReceiptUpload(ctx)
  assert.equal(topics, 0)
  assert.match(replies[0], /Данные оплаты устарели/)
})

test('empty cart never creates an admin receipt card', async (t) => {
  t.mock.method(UserModel as any, 'findOne', async () => ({ fio: 'Owner' }))
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Team', subscriptions: new Map() }))
  t.mock.method(CartModel as any, 'findOne', async () => ({ items: [] }))
  const replies: string[] = []
  let topics = 0
  const ctx: any = {
    from: { id: 10 }, session: { payment: { product: 'cart', teamId: 'team', method: 'rub' }, waitingForReceipt: true },
    message: { photo: [{ file_id: 'receipt' }] },
    api: { createForumTopic: async () => { topics++ } },
    react: async () => {}, reply: async (text: string) => { replies.push(text) },
  }
  await handleReceiptUpload(ctx)
  assert.equal(topics, 0)
  assert.match(replies[0], /Корзина пуста/)
})

test('admin sees the confirmation error as a Telegram alert', async (t) => {
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10 }))
  t.mock.method(PaymentModel as any, 'find', () => ({ sort: async () => [{ id: '507f1f77bcf86cd799439011', productId: 'procontent' }] }))
  t.mock.method(PaymentModel as any, 'findOneAndUpdate', async () => { throw new Error('Database unavailable') })
  const alerts: any[] = []
  const ctx: any = { from: { id: 99 }, answerCallbackQuery: async (alert: any) => { alerts.push(alert) } }
  await handleAdminAccept(ctx, 'team', 'ID: 10', 123)
  assert.equal(alerts[0].show_alert, true)
  assert.match(alerts[0].text, /Database unavailable/)
})

test('payment ID button finds its record without the admin message link', async (t) => {
  t.mock.method(PaymentModel as any, 'findById', async () => ({ id: '507f1f77bcf86cd799439011', teamId: 'team', productId: 'procontent' }))
  const messageLookup = t.mock.method(PaymentModel as any, 'find', () => { throw new Error('message lookup should not run') })
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10 }))
  t.mock.method(PaymentModel as any, 'findOneAndUpdate', async () => { throw new Error('Database unavailable') })
  const alerts: any[] = []
  const ctx: any = { from: { id: 99 }, answerCallbackQuery: async (alert: any) => { alerts.push(alert) } }
  await handleAdminAccept(ctx, 'p:507f1f77bcf86cd799439011', 'ID: 10', 123)
  assert.equal(messageLookup.mock.callCount(), 0)
  assert.match(alerts[0].text, /Database unavailable/)
})

test('cart confirmation error is shown as a Telegram alert', async (t) => {
  t.mock.method(PaymentModel as any, 'findById', async () => ({ id: '507f1f77bcf86cd799439011' }))
  t.mock.method(PaymentModel as any, 'findOneAndUpdate', async () => { throw new Error('Database unavailable') })
  const alerts: any[] = []
  const ctx: any = { from: { id: 99 }, answerCallbackQuery: async (alert: any) => { alerts.push(alert) } }
  await handleCartAccept(ctx, '507f1f77bcf86cd799439011')
  assert.equal(alerts[0].show_alert, true)
  assert.match(alerts[0].text, /Database unavailable/)
})

test('expired Telegram callback reports the result in the admin topic', async () => {
  const messages: any[] = []
  const ctx: any = {
    callbackQuery: { message: { chat: { id: -100 }, message_thread_id: 88 } },
    answerCallbackQuery: async () => { throw new Error('query is too old and response timeout expired') },
    api: { sendMessage: async (...args: any[]) => { messages.push(args) } },
  }
  await answerPaymentCallback(ctx, 'Уже принято', true)
  assert.deepEqual(messages[0], [-100, 'Уже принято', { message_thread_id: 88 }])
})

test('payment error shown to admins hides embedded API credentials', () => {
  const text = paymentDecisionErrorText(new Error('request to https://api.telegram.org/bot123:secret/getMe failed'))
  assert.doesNotMatch(text, /123:secret/)
})
