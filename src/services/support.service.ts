import { notifyDevices, pushKey } from './webPush.js'
import { isDeepStrictEqual } from 'node:util'
import { InlineKeyboard, type Api, type Context } from 'grammy'
import { Types } from 'mongoose'
import { SUPPORT_GROUP_ID } from '../config/env.js'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { SupportMessageModel } from '../models/SupportMessage.js'
import { TeamModel } from '../models/Team.js'
import { UserModel } from '../models/User.js'
import { auditLogService } from './auditLog.service.js'
import { PaymentModel } from '../models/Payment.js'
import { supportContextText, type SupportMetadata } from './supportContext.js'
import { ConversationModel } from '../models/Conversation.js'
import { getAdminAccess, listAdminAccess } from './adminAccess.service.js'

export const SUPPORT_AUTO_CLOSE_HOURS = Math.max(1, Number(process.env.SUPPORT_AUTO_CLOSE_HOURS || 1) || 1)

function messagePayload(ctx: Context) {
  return supportPayload(ctx.message)
}

export function supportPayload(message: import('grammy/types').Message | undefined) {
  const attachments: Array<{
    type: 'image' | 'document' | 'video' | 'voice'
    telegramFileId: string
    fileName?: string
    mimeType?: string
  }> = []
  if (message?.photo?.length)
    attachments.push({ type: 'image', telegramFileId: message.photo.at(-1)!.file_id })
  if (message?.document)
    attachments.push({
      type: 'document',
      telegramFileId: message.document.file_id,
      fileName: message.document.file_name,
      mimeType: message.document.mime_type,
    })
  if (message?.video)
    attachments.push({
      type: 'video',
      telegramFileId: message.video.file_id,
      fileName: message.video.file_name,
      mimeType: message.video.mime_type,
    })
  const audio = message?.voice || message?.audio
  if (audio) attachments.push({ type: 'voice', telegramFileId: audio.file_id, mimeType: audio.mime_type })
  return { text: message?.text || message?.caption || null, attachments }
}

export function buildSupportTopicKeyboard(input: {
  ticketId: string
  userId: number
  status: 'open' | 'closed'
  teams: Array<{ id?: string; _id?: unknown; name: string }>
}) {
  const keyboard = new InlineKeyboard()
    .text('👤 Профиль и управление', `support:profile:${input.userId}`)
    .row()
  for (const team of input.teams) {
    keyboard
      .text(`👥 Открыть команду «${team.name}»`.slice(0, 60), `support:team:${team.id || String(team._id)}`)
      .row()
  }
  keyboard
    .url('✉️ Открыть Telegram-профиль', `tg://user?id=${input.userId}`)
    .row()
    .text(
      input.status === 'open' ? '✅ Завершить обращение' : '🔓 Возобновить обращение',
      input.status === 'open' ? `support:close:${input.ticketId}` : `support:reopen:${input.ticketId}`
    )
  return keyboard
}

async function updateSupportTopicKeyboard(api: Api, ticket: any, status: 'open' | 'closed') {
  if (!ticket.cardMessageId) return false
  const teams = await TeamModel.find({
    $or: [{ ownerId: ticket.userId }, { 'members.telegramId': ticket.userId }],
  }).select('name')
  await api.editMessageReplyMarkup(SUPPORT_GROUP_ID, ticket.cardMessageId, {
    reply_markup: buildSupportTopicKeyboard({
      ticketId: ticket.id,
      userId: ticket.userId,
      status,
      teams,
    }),
  })
  return true
}

export async function saveSupportMessage(input: {
  ticketId: string
  senderType: 'user' | 'admin' | 'system'
  senderId?: number
  text?: string | null
  attachments?: Array<{
    type: 'image' | 'document' | 'video' | 'voice'
    telegramFileId: string
    fileName?: string
    mimeType?: string
  }>
  source: 'telegram' | 'web'
  replyTo?: string
  telegramSourceMessageId?: number
  telegramDestinationMessageId?: number
}) {
  const message = await SupportMessageModel.findOneAndUpdate(
    input.telegramSourceMessageId
      ? {
          ticketId: input.ticketId,
          source: input.source,
          telegramSourceMessageId: input.telegramSourceMessageId,
          senderType: input.senderType,
        }
      : { _id: new Types.ObjectId() },
    { $setOnInsert: input },
    { upsert: true, new: true, runValidators: true }
  )
  const activityAt = new Date()
  await SupportTicketModel.updateOne(
    { _id: input.ticketId, status: 'open' },
    {
      $set: { updatedAt: activityAt, lastActivityAt: activityAt,
        ...(input.senderType !== 'system' && { lastSender: input.senderType }) },
      ...(input.senderType === 'user' && { $min: { waitingSince: activityAt } }),
      ...(input.senderType === 'admin' && { $unset: { waitingSince: 1, remindedAdmins: 1 } }),
    }
  )
  await auditLogService.createLog({
    notify: input.source === 'web' ? 'background' : true,
    type: input.senderType === 'admin' ? 'support.message_admin' : 'support.message_user',
    actorType: input.senderType === 'admin' ? 'admin' : 'user',
    actorTelegramId: input.senderId,
    metadata: {
      ticketId: input.ticketId,
      source: input.source,
      hasAttachments: Boolean(input.attachments?.length),
    },
  })
  if (pushKey && input.senderType === 'user') {
    void listAdminAccess().then(async admins => {
      for (const id of new Set(admins.map(admin => admin.telegramId))) {
        if (id === input.senderId || !(await getAdminAccess(id))?.permissions.includes('support.reply')) continue
        await notifyDevices(id, 'Новое сообщение в поддержке', '/admin/support/' + input.ticketId)
      }
    }).catch(() => console.warn('Push unavailable'))
  }
  if (pushKey && input.senderType === 'admin') {
    void SupportTicketModel.findById(input.ticketId).select('userId').lean().then(ticket =>
      ticket && notifyDevices(ticket.userId, 'Поддержка ответила на обращение', '/support/' + input.ticketId)
    ).catch(() => console.warn('Push unavailable'))
  }
  return message
}

export function listSupportTicketsForUser(userId: number) {
  return SupportTicketModel.find({ userId }).sort({ updatedAt: -1 })
}

export function listAllSupportTickets() {
  return SupportTicketModel.find().sort({ updatedAt: -1 })
}

export async function getSupportTicketWithMessages(ticketId: string, ownerId?: number, params?: URLSearchParams) {
  const ticket = await SupportTicketModel.findOne({
    _id: ticketId,
    ...(ownerId === undefined ? {} : { userId: ownerId }),
  })
  if (!ticket) return null
  if (params?.has('window')) {
    const before = params.get('before')
    const since = Number(params.get('since'))
    const cursor = Date.now()
    const delta = !before && since > 0 && since <= cursor
    const boundary = before && /^[a-f0-9]{24}$/i.test(before)
      ? await SupportMessageModel.findOne({ ticketId: ticket._id, _id: before }).select('createdAt').lean()
      : null
    if (before && !boundary) return null
    const limit = delta ? 100 : 30
    const rows = await SupportMessageModel.find({
      ticketId: ticket._id,
      ...(boundary && { $or: [
        { createdAt: { $lt: boundary.createdAt } },
        { createdAt: boundary.createdAt, _id: { $lt: boundary._id } },
      ] }),
      ...(delta && { updatedAt: { $gte: new Date(since - 1000) } }),
    }).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean()
    const more = rows.length > limit
    // A long absence can cover many changes. Restart from the latest contiguous window.
    if (delta && more) {
      const latest = await SupportMessageModel.find({ ticketId: ticket._id })
        .sort({ createdAt: -1, _id: -1 }).limit(30).lean()
      return { ticket, messages: latest.reverse(), window: { cursor, partial: false, hasOlder: true } }
    }
    return { ticket, messages: rows.slice(0, limit).reverse(), window: {
      cursor, partial: delta || !!boundary, hasOlder: more,
    } }
  }
  const messages = await SupportMessageModel.find({ ticketId: ticket._id }).sort({ createdAt: 1 })
  return { ticket, messages, window: undefined }
}

async function setDeliveryReaction(ctx: Context, delivered: boolean) {
  try {
    await ctx.react(delivered ? '👍' : '👎')
  } catch (error) {
    // Реакции могут быть отключены настройками конкретного чата.
    console.error('Не удалось поставить реакцию на сообщение:', error)
  }
}

type LinkedMessage = {
  senderType: string
  telegramSourceMessageId?: number | null
  telegramDestinationMessageId?: number | null
}
export function replyParameters(message: LinkedMessage | undefined, recipient: 'admin' | 'user') {
  const id =
    message?.senderType === recipient
      ? message.telegramSourceMessageId
      : message?.telegramDestinationMessageId
  return id ? { reply_parameters: { message_id: id, allow_sending_without_reply: true } } : {}
}

// Web messages live only in the forum until someone quotes them in the user's chat.
export async function ensureUserReplyTarget(api: Api, userId: number, parent?: LinkedMessage & { id: string; source: string }) {
  if (parent?.source !== 'web' || parent.senderType !== 'user' ||
      parent.telegramSourceMessageId || !parent.telegramDestinationMessageId) return parent
  try {
    const original = await api.copyMessage(userId, SUPPORT_GROUP_ID, parent.telegramDestinationMessageId)
    await SupportMessageModel.updateOne(
      { _id: parent.id, telegramSourceMessageId: null },
      { $set: { telegramSourceMessageId: original.message_id } },
    )
    return { senderType: 'user', telegramSourceMessageId: original.message_id }
  } catch (error) {
    // The original forum message may have been deleted. Still deliver the answer.
    if ((error as { error_code?: number }).error_code !== 400) throw error
    return parent
  }
}

async function telegramParent(ctx: Context, ticketId: string, sender: 'admin' | 'user') {
  const messageId = ctx.message?.reply_to_message?.message_id
  if (!messageId) return undefined
  return (
    (await SupportMessageModel.findOne({
      ticketId,
      $or: [
        { senderType: sender, telegramSourceMessageId: messageId },
        { senderType: sender === 'user' ? 'admin' : 'user', telegramDestinationMessageId: messageId },
      ],
    })) || undefined
  )
}

export function copyConversationMessage(
  ctx: Context,
  targetChatId: number,
  messageThreadId?: number,
  parent?: LinkedMessage
) {
  return ctx.api.copyMessage(targetChatId, ctx.chat!.id, ctx.message!.message_id, {
    message_thread_id: messageThreadId,
    ...replyParameters(parent, messageThreadId ? 'admin' : 'user'),
  })
}

export async function deliverUserMessageToAdmin(ctx: Context, adminChatId: number, adminThreadId?: number) {
  try {
    const delivered = await copyConversationMessage(ctx, adminChatId, adminThreadId)
    await setDeliveryReaction(ctx, true)
    return delivered
  } catch (error) {
    console.error('Не удалось доставить сообщение пользователя:', error)
    await setDeliveryReaction(ctx, false)
    await ctx.reply('⚠️ Не удалось доставить сообщение. Попробуйте ещё раз чуть позже.')
    return null
  }
}

/** Общая Telegram-доставка ответа администратора без изменения содержимого сообщения. */
export async function deliverAdminMessageToUser(
  ctx: Context,
  targetUserId: number,
  afterDelivery?: (delivered: { message_id: number }) => Promise<void>,
  parent?: LinkedMessage
) {
  try {
    const delivered = await copyConversationMessage(ctx, targetUserId, undefined, parent)
    if (afterDelivery) await afterDelivery(delivered)
    await setDeliveryReaction(ctx, true)
    return delivered
  } catch (error) {
    console.error('Не удалось доставить сообщение администратора:', error)
    await setDeliveryReaction(ctx, false)
    await ctx.reply('⚠️ Не удалось доставить сообщение пользователю.')
    return null
  }
}

export async function getOpenSupportTicket(userId: number) {
  return SupportTicketModel.findOne({ userId, status: 'open' }).sort({ createdAt: -1 })
}

const ticketCreationLocks = new Map<number, Promise<any>>()

async function syncSupportConversation(ticket: any) {
  if (ConversationModel.db.readyState !== 1) return null
  const conversation = await ConversationModel.findOneAndUpdate(
    { type: 'support', contextId: ticket.id },
    {
      $set: {
        userId: ticket.userId,
        status: ticket.status,
        adminChatId: SUPPORT_GROUP_ID,
        adminThreadId: ticket.threadId,
        adminMessageId: ticket.cardMessageId || null,
        lastActivityAt: ticket.lastActivityAt || ticket.updatedAt || new Date(),
        closedAt: ticket.closedAt || null,
        closeReason: ticket.closeReason || null,
      },
      $setOnInsert: { openedBy: 'user', userActive: false },
    },
    { upsert: true, new: true, runValidators: true }
  )
  if (!ticket.conversationId || String(ticket.conversationId) !== conversation.id) {
    ticket.conversationId = conversation._id
    await ticket.save()
  }
  return conversation
}

async function contextDetails(metadata?: SupportMetadata) {
  if (!metadata) return ''
  const [payment, team] = await Promise.all([
    metadata.paymentId ? PaymentModel.findById(metadata.paymentId) : null,
    metadata.teamId ? TeamModel.findById(metadata.teamId) : null,
  ])
  return supportContextText(metadata, payment, team)
}

async function applySupportContext(api: Api, ticket: any, metadata?: SupportMetadata) {
  if (!metadata || isDeepStrictEqual(ticket.metadata?.toObject?.() || ticket.metadata, metadata))
    return ticket
  // Keep previous context in the topic history when reusing an open ticket.
  await api.sendMessage(
    SUPPORT_GROUP_ID,
    `💬 Контекст обращения обновлён\n\n${await contextDetails(metadata)}`,
    {
      message_thread_id: ticket.threadId,
    }
  )
  ticket.metadata = metadata
  await ticket.save()
  return ticket
}

export async function createSupportTicketForUser(
  api: Api,
  userId: number,
  telegramProfile?: { username?: string },
  metadata?: SupportMetadata
) {
  const inflight = ticketCreationLocks.get(userId)
  if (inflight) return applySupportContext(api, await inflight, metadata)
  const existing = await getOpenSupportTicket(userId)
  if (existing) {
    if (existing.cardMessageId) {
      await syncSupportConversation(existing)
      return applySupportContext(api, existing, metadata)
    }
    // An earlier card send may have failed after the ticket was inserted.
    // Its forum topic was closed, so keeping this open ticket blocks every retry.
    await SupportTicketModel.deleteOne({ _id: existing._id, status: 'open', cardMessageId: null })
  }

  const creation = (async () => {
    const rechecked = await getOpenSupportTicket(userId)
    if (rechecked) {
      await syncSupportConversation(rechecked)
      return applySupportContext(api, rechecked, metadata)
    }
    const [existingProfile, teams, context] = await Promise.all([
      UserModel.findOne({ telegramId: userId }),
      TeamModel.find({ $or: [{ ownerId: userId }, { 'members.telegramId': userId }] }).select('name ownerId members'),
      contextDetails(metadata),
    ])
    const profile = existingProfile || await UserModel.create({ telegramId: userId, reg: 'none', regStep: 'fio' })
    const username = telegramProfile?.username ? `@${telegramProfile.username}` : `ID ${userId}`
    const topic = await api.createForumTopic(SUPPORT_GROUP_ID, `🆘 ${(profile.fio || username).slice(0, 70)}`)
    let ticket: any
    try {
      ticket = await SupportTicketModel.create({
        userId,
        threadId: topic.message_thread_id,
        lastActivityAt: new Date(),
        lastSender: 'user',
        waitingSince: new Date(),
        ...(metadata ? { metadata } : {}),
      })
      const details = [
        '🆘 Новое обращение',
        context,
        `👤 ${profile.fio || 'Имя не указано'}`,
        telegramProfile?.username ? `🔗 @${telegramProfile.username}` : null,
        `🆔 ID: ${userId}`,
        `🏙 Город: ${profile.city || 'не указан'}`,
        `⛪ Церковь: ${profile.church || 'не указана'}`,
        '',
        '👥 Команды:',
        ...(teams.length
          ? teams.map(
              (team) =>
                `• ${team.name} — ${team.ownerId === userId ? 'администратор команды' : 'участник команды'} (${team.members?.length || 0})`
            )
          : ['• Не состоит в команде']),
        '',
        '💬 Чтобы ответить пользователю, просто отправьте сообщение в этом топике.',
      ]
        .filter(Boolean)
        .join('\n')
      const keyboard = buildSupportTopicKeyboard({
        ticketId: ticket.id,
        userId,
        status: 'open',
        teams,
      })
      const card = await api.sendMessage(SUPPORT_GROUP_ID, details, {
        message_thread_id: ticket.threadId,
        reply_markup: keyboard,
      })
      ticket.cardMessageId = card.message_id
      await ticket.save()
      await syncSupportConversation(ticket)
      return ticket
    } catch (error: any) {
      await api.closeForumTopic(SUPPORT_GROUP_ID, topic.message_thread_id).catch(() => {})
      if (ticket) {
        await SupportTicketModel.deleteOne({ _id: ticket._id, cardMessageId: null }).catch((cleanupError) =>
          console.error('Не удалось удалить незавершённое обращение:', cleanupError)
        )
      }
      if (error?.code === 11000) {
        const winner = await getOpenSupportTicket(userId)
        if (winner) return applySupportContext(api, winner, metadata)
      }
      throw error
    }
  })().finally(() => ticketCreationLocks.delete(userId))
  ticketCreationLocks.set(userId, creation)
  return creation
}

export async function createSupportTicket(ctx: Context, userId: number) {
  const session = (
    ctx as Context & { session?: { supportDraft?: import('./supportContext.js').SupportDraft } }
  ).session
  const draft = session?.supportDraft
  const ticket = await createSupportTicketForUser(
    ctx.api,
    userId,
    { username: ctx.from?.username },
    draft?.step === 'message' ? draft.metadata : undefined
  )
  if (session && session.supportDraft === draft) session.supportDraft = undefined
  return ticket
}

export async function sendUserMessageToSupport(ctx: Context, userId: number) {
  const ticket = await createSupportTicket(ctx, userId)
  const parent = await telegramParent(ctx, ticket.id, 'user')
  await forwardUserReply(ctx, ticket, userId, parent)
  return ticket
}

// A web conversation may be open even when the Telegram session is outside support.
// Route only explicit replies to a known message in this user's open ticket.
export async function relayQuotedSupportReply(ctx: Context) {
  if (ctx.chat?.type !== 'private' || !ctx.from || !ctx.message?.reply_to_message) return false
  const ticket = await getOpenSupportTicket(ctx.from.id)
  if (!ticket) return false
  const parent = await telegramParent(ctx, ticket.id, 'user')
  if (!parent || parent.senderType !== 'admin') return false
  try {
    await forwardUserReply(ctx, ticket, ctx.from.id, parent)
    await setDeliveryReaction(ctx, true)
  } catch {
    await setDeliveryReaction(ctx, false)
    await ctx.reply('Не удалось передать ответ в поддержку. Попробуй ещё раз.')
  }
  return true
}

async function forwardUserReply(
  ctx: Context,
  ticket: { id: string; threadId: number },
  userId: number,
  parent?: LinkedMessage & { id: string }
) {
  let delivered: Awaited<ReturnType<typeof copyConversationMessage>>
  try {
    delivered = await copyConversationMessage(ctx, SUPPORT_GROUP_ID, ticket.threadId, parent)
  } catch (error) {
    const description = String((error as any)?.description || (error as any)?.message || '')
    if (!/topic.*closed|message thread is closed/i.test(description)) throw error
    await ctx.api.reopenForumTopic(SUPPORT_GROUP_ID, ticket.threadId)
    delivered = await copyConversationMessage(ctx, SUPPORT_GROUP_ID, ticket.threadId, parent)
  }
  const payload = messagePayload(ctx)
  await saveSupportMessage({
    ticketId: ticket.id,
    senderType: 'user',
    senderId: userId,
    source: 'telegram',
    replyTo: parent?.id,
    telegramSourceMessageId: ctx.message!.message_id,
    telegramDestinationMessageId: delivered.message_id,
    ...payload,
  })
}

export async function closeSupportTicket(api: Api, ticketId: string, closedBy: 'user' | 'admin') {
  const ticket = await SupportTicketModel.findOneAndUpdate(
    { _id: ticketId, status: 'open' },
    { status: 'closed', closedBy, closeReason: 'manual', closedAt: new Date() },
    { new: true }
  )
  if (!ticket) return null
  await syncSupportConversation(ticket)

  await updateSupportTopicKeyboard(api, ticket, 'closed').catch((error) =>
    console.error('Не удалось обновить клавиатуру support-карточки:', error)
  )

  const notification =
    closedBy === 'admin'
      ? '🔒 Обращение завершено\n\nВаше обращение было завершено службой поддержки.\n\nЕсли потребуется помощь снова —\nвы всегда можете создать новое обращение.'
      : '✅ Пользователь завершил обращение.'

  if (closedBy === 'admin') await api.sendMessage(ticket.userId, notification)
  else {
    await api.sendMessage(SUPPORT_GROUP_ID, notification, { message_thread_id: ticket.threadId })
  }

  try {
    await api.closeForumTopic(SUPPORT_GROUP_ID, ticket.threadId)
  } catch (error) {
    console.error('Не удалось закрыть тему поддержки:', error)
  }
  return ticket
}

export async function reopenSupportTicket(api: Api, ticketId: string, actorId: number, actor: 'admin' | 'user' = 'admin') {
  const now = new Date()
  const ticket = await SupportTicketModel.findOneAndUpdate(
    { _id: ticketId, status: 'closed', ...(actor === 'user' && { userId: actorId }) },
    {
      $set: {
        status: 'open',
        reopenedAt: now,
        reopenedBy: actorId,
        lastActivityAt: now,
        lastSender: 'user',
        waitingSince: now,
        cardKeyboardSyncPending: false,
      },
      $unset: { closedAt: '', closedBy: '', closeReason: '', remindedAdmins: '' },
    },
    { new: true }
  )
  if (!ticket) return null
  await syncSupportConversation(ticket)

  await api
    .reopenForumTopic(SUPPORT_GROUP_ID, ticket.threadId)
    .catch((error) => console.error('Не удалось открыть тему поддержки:', error))
  await updateSupportTopicKeyboard(api, ticket, 'open').catch((error) =>
    console.error('Не удалось обновить клавиатуру support-карточки:', error)
  )

  let userNotified = true
  await api
    .sendMessage(
      ticket.userId,
      '🔓 Ваше обращение снова открыто\n\nВы можете продолжить общение с поддержкой.'
    )
    .catch(() => {
      userNotified = false
    })
  await api.sendMessage(
    SUPPORT_GROUP_ID,
    `🔓 Обращение возобновлено\n\n${actor === 'user' ? 'Пользователь' : 'Администратор'} снова открыл обращение.${
      userNotified ? '' : '\n\n⚠️ Не удалось доставить уведомление пользователю.'
    }`,
    { message_thread_id: ticket.threadId }
  )
  return ticket
}

async function syncAutoClosedCard(api: Api, ticket: any, retry = false) {
  try {
    if (await updateSupportTopicKeyboard(api, ticket, 'closed')) {
      await SupportTicketModel.updateOne(
        { _id: ticket.id, status: 'closed' },
        { $set: { cardKeyboardSyncPending: false } }
      )
      return true
    }
  } catch (error) {
    console.error(
      retry
        ? 'Не удалось повторно обновить клавиатуру support-карточки:'
        : 'Не удалось обновить клавиатуру support-карточки:',
      error
    )
    // A missing/deleted Telegram message cannot be repaired by another attempt.
    if ((error as { error_code?: number })?.error_code === 400) {
      await SupportTicketModel.updateOne(
        { _id: ticket.id, status: 'closed' },
        { $set: { cardKeyboardSyncPending: false } }
      )
    }
  }
  return false
}

/** Атомарно забирает только ещё открытые просроченные обращения. Поэтому
 * параллельные/повторные worker runs не дублируют закрытие и уведомления. */
export async function remindWaitingSupport(api: Api, now = new Date()) {
  // Classify pre-release conversations once, without overriding concurrent replies.
  const legacy = await SupportTicketModel.find({ status: 'open', lastSender: { $exists: false } })
    .select('lastActivityAt createdAt reopenedAt').lean()
  for (const ticket of legacy) {
    const last = await SupportMessageModel.findOne({
      ticketId: ticket._id, senderType: { $in: ['admin', 'user'] },
      ...(ticket.reopenedAt && { createdAt: { $gte: ticket.reopenedAt } }),
    }).sort({ createdAt: -1, _id: -1 }).select('senderType createdAt').lean()
    const lastSender = last?.senderType || 'user'
    await SupportTicketModel.updateOne(
      { _id: ticket._id, status: 'open', lastSender: { $exists: false } },
      { $set: { lastSender, ...(lastSender === 'user' && {
        waitingSince: last?.createdAt || ticket.lastActivityAt || ticket.createdAt,
      }) } }, { timestamps: false }
    )
  }
  const waiting = await SupportTicketModel.find({
    status: 'open', lastSender: 'user', waitingSince: { $lte: new Date(now.getTime() - 15 * 60_000) },
  }).select('waitingSince remindedAdmins').lean()
  if (!waiting.length) return
  const recipients = new Set((await listAdminAccess()).map((a) => a.telegramId).filter((id) => id > 0))
  for (const adminId of recipients) {
    if (!waiting.some((t) => !t.remindedAdmins?.includes(adminId))) continue
    if (!(await getAdminAccess(adminId))?.permissions.includes('support.reply')) continue
    for (const ticket of waiting) {
      if (ticket.remindedAdmins?.includes(adminId)) continue
      const current = { _id: ticket._id, status: 'open', lastSender: 'user', waitingSince: ticket.waitingSince } as const
      const claim = await SupportTicketModel.updateOne(
        { ...current, remindedAdmins: { $ne: adminId } },
        { $addToSet: { remindedAdmins: adminId } }, { timestamps: false }
      )
      if (!claim.modifiedCount) continue
      try {
        const url = new URL('/admin/support/' + ticket._id, process.env.HUB_WEB_ORIGIN || process.env.MINI_APP_URL)
        await api.sendMessage(adminId, 'Обращение ждёт ответа уже 15 минут или дольше. Пожалуйста, ответь клиенту.', {
          reply_markup: new InlineKeyboard().url('Открыть диалог', url.href),
        })
      } catch (error) {
        const code = (error as { error_code?: number })?.error_code
        if (code !== 403 && code !== 400)
          await SupportTicketModel.updateOne(current, { $pull: { remindedAdmins: adminId } }, { timestamps: false })
        console.warn('Support reminder delivery failed', code)
      }
    }
  }
}

export async function autoCloseInactiveSupportTickets(api: Api, now = new Date()) {
  // A previous run may have closed the ticket while Telegram was unreachable.
  const pendingCards = await SupportTicketModel.find({
    status: 'closed',
    cardKeyboardSyncPending: true,
    cardMessageId: { $ne: null },
  })
  for (const ticket of pendingCards) {
    await syncAutoClosedCard(api, ticket, true)
  }
  const cutoff = new Date(now.getTime() - SUPPORT_AUTO_CLOSE_HOURS * 60 * 60 * 1000)
  const idle = {
    status: 'open' as const,
    lastSender: 'admin' as const,
    $or: [
      { lastActivityAt: { $lte: cutoff } },
      { lastActivityAt: null, updatedAt: { $lte: cutoff } },
      { lastActivityAt: { $exists: false }, updatedAt: { $lte: cutoff } },
      { lastActivityAt: null, updatedAt: null, createdAt: { $lte: cutoff } },
    ],
  }
  const candidates = await SupportTicketModel.find(idle).select({ _id: 1 })

  let closed = 0
  for (const candidate of candidates) {
    const ticket = await SupportTicketModel.findOneAndUpdate(
      { ...idle, _id: candidate._id },
      {
        $set: {
          status: 'closed',
          closedBy: 'system',
          closeReason: 'inactivity',
          closedAt: now,
          cardKeyboardSyncPending: true,
        },
      },
      { new: true }
    )
    if (!ticket) continue
    await syncSupportConversation(ticket)
    closed += 1
    const cardUpdated = await syncAutoClosedCard(api, ticket)
    let userNotified = true
    await api
      .sendMessage(
        ticket.userId,
        '🔒 Обращение закрыто автоматически\n\nВ чате не было активности больше часа,\nпоэтому обращение было закрыто.\n\nЕсли помощь понадобится снова —\nпросто напишите нам или обратитесь в поддержку ещё раз.'
      )
      .catch((error) => {
        userNotified = false
        console.error('Не удалось уведомить пользователя об auto-close:', error)
      })
    await api
      .sendMessage(
        SUPPORT_GROUP_ID,
        `🔒 Обращение закрыто автоматически\n\nПричина:\nнет активности более 1 часа.\n\n${
          userNotified ? 'Пользователь уведомлён.' : '⚠️ Не удалось доставить уведомление пользователю.'
        }`,
        {
          message_thread_id: ticket.threadId,
          ...(!cardUpdated && {
            reply_markup: new InlineKeyboard().text(
              '🔓 Возобновить обращение',
              `support:reopen:${ticket.id}`
            ),
          }),
        }
      )
      .catch((error) => console.error('Не удалось уведомить support topic об auto-close:', error))
    await api
      .closeForumTopic(SUPPORT_GROUP_ID, ticket.threadId)
      .catch((error) => console.error('Не удалось закрыть тему поддержки:', error))
    await auditLogService.createLog({
      type: 'support.auto_closed',
      actorType: 'system',
      targetUserId: ticket.userId,
      metadata: {
        ticketId: ticket.id,
        threadId: ticket.threadId,
        inactivityHours: SUPPORT_AUTO_CLOSE_HOURS,
      },
    })
  }
  return closed
}

export async function closeOpenTicketForUser(api: Api, userId: number) {
  const ticket = await getOpenSupportTicket(userId)
  if (!ticket) return null
  return closeSupportTicket(api, ticket.id, 'user')
}

export async function relayAdminMessage(ctx: Context) {
  if (ctx.chat?.id !== SUPPORT_GROUP_ID || !ctx.message?.message_thread_id) return false
  if (!ctx.from || ctx.from.is_bot) return true
  if (!(await getAdminAccess(ctx.from.id))?.permissions.includes('support.reply')) return true

  const ticket = await SupportTicketModel.findOne({
    threadId: ctx.message.message_thread_id,
    status: 'open',
  })
  if (!ticket) return true

  await deliverSupportReply(ctx, ticket.id, ticket.userId)
  return true
}

export async function deliverSupportReply(ctx: Context, ticketId: string, userId: number) {
  if (!ctx.from || !ctx.message) return null
  const adminId = ctx.from.id
  const sourceMessageId = ctx.message.message_id

  const parent = await telegramParent(ctx, ticketId, 'admin')
  return deliverAdminMessageToUser(
    ctx,
    userId,
    async (delivered) => {
      const payload = messagePayload(ctx)
      await saveSupportMessage({
        ticketId,
        senderType: 'admin',
        senderId: adminId,
        source: 'telegram',
        replyTo: parent?.id,
        telegramSourceMessageId: sourceMessageId,
        telegramDestinationMessageId: delivered.message_id,
        ...payload,
      })
    },
    await ensureUserReplyTarget(ctx.api, userId, parent)
  )
}
