import assert from 'node:assert/strict'
import test from 'node:test'
import { SupportTicketModel } from '../src/models/SupportTicket.js'
import { SupportMessageModel } from '../src/models/SupportMessage.js'
import {
  getSupportTicketWithMessages,
  relayQuotedSupportReply,
  replyParameters,
  supportPayload,
} from '../src/services/support.service.js'

test('support lookup applies user ownership and returns its messages', async (t) => {
  let filter: any
  t.mock.method(SupportTicketModel as any, 'findOne', async (value: any) => {
    filter = value
    return { _id: 'ticket-1', userId: 42 }
  })
  t.mock.method(SupportMessageModel as any, 'find', () => ({ sort: async () => [{ text: 'hello' }] }))
  const result = await getSupportTicketWithMessages('507f1f77bcf86cd799439011', 42)
  assert.equal(filter.userId, 42)
  assert.equal(result?.messages[0].text, 'hello')
})

test('admin support lookup deliberately omits owner restriction', async (t) => {
  let filter: any
  t.mock.method(SupportTicketModel as any, 'findOne', async (value: any) => {
    filter = value
    return null
  })
  await getSupportTicketWithMessages('507f1f77bcf86cd799439011')
  assert.equal('userId' in filter, false)
})

test('a reply points to the right copy in each Telegram chat', () => {
  const parent = { senderType: 'user', telegramSourceMessageId: 11, telegramDestinationMessageId: 25 }
  const reply = (id: number) => ({ reply_parameters: { message_id: id, allow_sending_without_reply: true } })
  assert.deepEqual(replyParameters(parent, 'user'), reply(11))
  assert.deepEqual(replyParameters(parent, 'admin'), reply(25))
  const answer = { ...parent, senderType: 'admin' }
  assert.deepEqual(replyParameters(answer, 'user'), reply(25))
  assert.deepEqual(replyParameters(answer, 'admin'), reply(11))
  const webOnly = { senderType: 'user', telegramDestinationMessageId: 42 }
  assert.deepEqual(replyParameters(webOnly, 'user'), {})
  assert.deepEqual(replyParameters(webOnly, 'admin'), reply(42))
  assert.deepEqual(replyParameters(undefined, 'admin'), {})
})

test('support retains media, highest resolution photo and captions', () => {
  const media = { file_id: 'file', mime_type: 'audio/ogg' }
  for (const kind of ['voice', 'audio', 'video', 'photo']) {
    const data = kind === 'photo' ? [{ file_id: 'thumb' }, media] : media
    const payload = supportPayload({ [kind]: data, caption: 'caption' } as any)
    assert.equal(payload.text, 'caption')
    assert.equal(payload.attachments[0].telegramFileId, 'file')
    assert.equal(
      payload.attachments[0].type,
      kind === 'video' ? 'video' : kind === 'photo' ? 'image' : 'voice',
    )
  }
})

test('Telegram reply to a CRM answer stays in the user’s own open ticket', async (t) => {
  const { auditLogService } = await import('../src/services/auditLog.service.js')
  t.mock.method(auditLogService as any, 'createLog', async () => ({}))
  t.mock.method(SupportTicketModel as any, 'findOne', (q: any) => {
    assert.deepEqual(q, { userId: 42, status: 'open' })
    return { sort: async () => ({ id: 'ticket', threadId: 123 }) }
  })
  t.mock.method(SupportTicketModel as any, 'updateOne', async () => ({}))
  t.mock.method(SupportMessageModel as any, 'findOne', async (filter: any) => {
    assert.equal(filter.ticketId, 'ticket')
    return filter.$or[1].telegramDestinationMessageId === 21
      ? { id: 'parent', senderType: 'admin', telegramSourceMessageId: 82, telegramDestinationMessageId: 21 }
      : null
  })
  let saved: any
  t.mock.method(
    SupportMessageModel as any,
    'findOneAndUpdate',
    async (_: any, update: any) => (saved = update.$setOnInsert),
  )
  const copy = t.mock.fn(async (_: number, _from: number, _id: number, options: any) => {
    assert.equal(options.message_thread_id, 123)
    assert.equal(options.reply_parameters.message_id, 82)
    return { message_id: 83 }
  })
  const ctx: any = {
    chat: { type: 'private', id: 42 },
    from: { id: 42 },
    message: { message_id: 22, reply_to_message: { message_id: 21 }, text: 'Ответ' },
    api: { copyMessage: copy },
    react: async () => {},
  }
  assert.equal(await relayQuotedSupportReply(ctx), true)
  assert.equal(saved.replyTo, 'parent')
  assert.equal(saved.senderId, 42)
  assert.equal(saved.ticketId, 'ticket')
  ctx.message.reply_to_message.message_id = 33
  assert.equal(await relayQuotedSupportReply(ctx), false)
  assert.equal(copy.mock.callCount(), 1)
})
