import { canContact, syncUsername } from './services/telegramContact.js'
import { isLibrarySender, syncPack } from './services/contentLibrary.service.js'
import { pendingLogin } from './services/browserLogin.service.js'
import { sendLoginCode, hubKeyboard } from './handlers/browserLogin.js'
import { handleYandex360Callback, handleYandex360Text } from './handlers/yandex360.handlers.js'
import { handleTutorialAdminMessage } from './handlers/tutorialAdmin.handlers.js'
import { bindKnownUser } from './services/yandex360.service.js'
import { handleProductJoinRequest, handleProductMemberJoined } from './services/groupJoinAccess.service.js'
import { markSupportUiOpened, markSupportUiClosed } from './ui/supportUi.js'
import { telegramDeliveryFallback } from './utils/telegramDeliveryFallback.js'
import { startSupportFlow, handleSupportFlowCallback, guardSupportSelection } from './handlers/supportFlow.handlers.js'
import { ProPresenterStreamModel } from './models/ProPresenterStream.js'
import { Bot, InlineKeyboard, session, type Context, type SessionFlavor } from 'grammy'
import {
  ONBOARDING_ASSET,
  getOnboardingCaption,
  getOnboardingKeyboard,
  isOnboardingCallback,
  parseOnboardingCallback,
} from './ui/onboarding.js'

import { initScreens } from './screens/index.js'
import { renderScreen } from './core/render.js'
import { packCb, parseCb } from './core/callback.js'
import { goTo, goBack, goHome } from './state/ui.js'
import {
  // activateContentSubscription,
  activateOrExtendContentSubscription,
  clearInputMode,
  setInputMode,
} from './services/user.service.js'
import {
  startRegistration,
  handleRegistrationText,
  finishRegistration,
} from './flows/registration/index.js'
import { buildAdminKeyboard } from './flows/registration/admin.js'

import dotenv from 'dotenv'
import { getOrCreateUser } from './services/user.service.js'
import { activateVolunteer } from './services/volunteer.service.js'
import { handleTeamTools, handleTeamInput } from './handlers/teamTools.js'
import { UserModel } from './models/User.js'
import { runReminders, runYandex360Reminders } from './services/reminder.service.js'
dotenv.config()
import { escapeUnderscore } from './utils/escape.js'
import { isAdmin } from './config/admin.js'
import { isAdmin as hasAdminAccess, hasAdminPermission } from './services/adminAccess.service.js'
import { handleSubscribeCheck, showSubscribeScreen } from './flows/subscribe/index.js'
import { INPUT_MODES } from './constants/input-modes.js'
import { createTeam } from './services/team.service.js'

import {
  addToCart,
  removeFromCart,
  getOrCreateCart,
  getPendingItems,
  getCartTotal,
  markCartInReview,
  setCartItemStatus,
  findCartItemByItemId,
  removeFromCartByItemId,
} from './services/cart.service.js'
import { getProduct } from './config/products.js'
import {
  activateTeamSubscription,
  rejectTeamSubscription,
  getTeamById,
  isOwner,
  transferTeamOwnership,
} from './services/team.service.js'
import { createTeamInvite } from './services/teamInvite.service.js'
import { getPendingBatches } from './services/proPresenterWaitlist.service.js'
import { handleContentChat } from './handlers/contentChat.handlers.js'
import { handleBack, handleHome, handleOpen } from './handlers/navigation.hadlers.js'
import {
  handleConfirmRegistration,
  handleEditField,
  handleEditingFieldText,
  handleEditRegistration,
  handleEditRegistrationBack,
} from './handlers/registration.handlers.js'
import {
  handleAcceptTeamInvite,
  handleCreateTeamStart,
  handleCreateTeamText,
  handleDeclineTeamInvite,
} from './handlers/team.hadler.js'
import {
  handleAddToCart,
  handleCartAccept,
  handleCartReject,
  handleCheckoutCart,
  handleRemoveFromCart,
} from './handlers/cart.handlers.js'
import {
  handlePropConfirmStream,
  handlePropHasStream,
  handlePropNoStream,
  handlePropNoStreamConfirm,
  handlePropWaitlistCountChoice,
  handlePropWaitlistDeviceCountText,
  handlePropSelectStream,
  handlePropVerifyAccept,
  handlePropVerifyReject,
  handlePropVerifyChange,
  handlePropVerifyChangeBack,
  handlePropVerifyRejectConfirm,
} from './handlers/propresenter.handlers.js'
import {
  handleAdminAccept,
  handleAdminReject,
  handleCustomPaymentRejectText,
  handleCryptoNetwork,
  handleCryptoSelected,
  handlePaid,
  handlePayMethod,
  handlePayProduct,
  handleReceiptUpload,
  handleRubBank,
  handleRubCardType,
  handleRubType,
  handlePaymentRejectBack,
  handlePaymentRejectReason,
  handlePaymentRetry,
  handlePaymentUndoConfirm,
  handlePaymentUndo,
  startCustomPaymentReject,
} from './handlers/payment.handlers.js'
import {
  closeConversation,
  openConversation,
  parseConversationCallback,
  relayActiveConversationMessage,
  reopenConversation,
  type ConversationType,
} from './services/conversation.service.js'

import {
  showAdminPanelMenu,
  showAdminTeamCard,
  showAdminUserCard,
  handleAdminPanelCallback,
  handleAdminPanelText,
} from './handlers/adminPanel.handlers.js'
import { apCb } from './constants/admin-panel.js'
import {
  adminExtendTeamSub,
  adminGetAllStreams,
  adminGetUserIdsInStream,
} from './services/adminPanel.service.js'
import {
  closeOpenTicketForUser,
  closeSupportTicket,
  relayAdminMessage,
  relayQuotedSupportReply,
  sendUserMessageToSupport,
  autoCloseInactiveSupportTickets,
  remindWaitingSupport,
  reopenSupportTicket,
} from './services/support.service.js'
import { auditLogService, recordOperationalEvent } from './services/auditLog.service.js'
import { bindStreamChat, setRenewalTargetDate, syncRenewalSummary } from './services/proPresenterRenewal.service.js'
import { handleRenewalCallback, showRenewalEntry, runRenewalAdminPrompts, runRenewalParticipantReminders } from './handlers/proPresenterRenewal.handlers.js'
import { handleDeviceCallback, handleDeviceNameText } from './handlers/proPresenterDevice.handlers.js'

const ADMIN_GROUP_ID = Number(process.env.ADMIN_GROUP_ID)
const CONTENT_GROUP_ID = Number(process.env.CONTENT_GROUP_ID)
const SUPPORT_GROUP_ID = Number(process.env.SUPPORT_GROUP_ID)
const SUNDAY_SCREENS_GROUP_ID = Number(process.env.SUNDAY_SCREENS_GROUP_ID)
const PROP_WAITLIST_THREAD_ID = Number(process.env.PROP_WAITLIST_THREAD_ID)
const PROP_STREAM_VERIFY_THREAD_ID = Number(process.env.PROP_STREAM_VERIFY_THREAD_ID)

if (!PROP_STREAM_VERIFY_THREAD_ID) {
  console.error('PROP_STREAM_VERIFY_THREAD_ID не задан в .env')
  process.exit(1)
}

if (!PROP_WAITLIST_THREAD_ID) {
  console.error('PROP_WAITLIST_THREAD_ID не задан в .env')
  process.exit(1)
}

if (!SUNDAY_SCREENS_GROUP_ID) {
  console.error('SUNDAY_SCREENS_GROUP_ID не задан')
  process.exit(1)
}

if (!ADMIN_GROUP_ID) {
  console.error('ADMIN_GROUP_ID не задан в .env')
  process.exit(1)
}
if (!CONTENT_GROUP_ID) {
  console.error('CONTENT_GROUP_ID не задан в .env')
  process.exit(1)
}
if (!SUPPORT_GROUP_ID) {
  console.error('SUPPORT_GROUP_ID не задан в .env')
  process.exit(1)
}
console.log(`🆘 Группа поддержки: ${SUPPORT_GROUP_ID}`)

export type MyContext = Context &
  SessionFlavor<{
    payment: null | {
      paymentId?: string
      product: string
      teamId?: string
      renewalCampaignId?: string
      renewalDeviceIds?: string[]
      method: string | null
      volunteerId?: number
      inviteLater?: boolean
      rubMethod?: string | null
      network?: string
      rubType?: 'card' | 'sbp'
      rubCardType?: 'mir' | 'mastercard'
      rubBank?: string
      transferName?: string
    }
    // volunteer:
    //   ownerId: number
    //   expiresAt: Date
    // }
    waitingForReceipt?: boolean
    volunteerId?: number
    teamInput?: { id: string; kind: 'rename' | 'search' }
    waitingForVolunteer?: boolean
    editingField?: 'fio' | 'city' | 'church' | 'prop_stream_no' | 'screens_end_date'

    webLogin?: string
    adminMode?: 'waiting_broadcast'
    broadcastDraft?: {
      audience: 'all' | 'stream'
      flowNumber?: number
      sourceChatId?: number
      messageIds: number[]
      mediaGroupId?: string
      isSending?: boolean
      includeHub?: boolean
    }
    supportUiMessageId?: number
    supportUiOpened?: boolean
    supportDraft?: import('./services/supportContext.js').SupportDraft
    inSupportMode?: boolean
    isExtension: boolean

    supportThreadId?: number
    supportPanelMessageId?: number

    paymentReject?: {
      paymentId: string
      chatId: number
      messageId: number
    }
    waitingForPaymentRejectReason?: boolean
    activeConversationId?: string
    deviceDraft?: { mode: 'user_name' | 'replace_name' | 'admin_name' | 'admin_replace' | 'slot_name' | 'seats_name'; teamId: string; flowNumber: number; name?: string; deviceId?: string; adminMessageId?: number }
    propWaitlistDraft?: { teamId: string; step: 'count' | 'confirm' | 'final'; deviceCount?: number }

    adminPanelInput?: any
    tutorialAdminInput?: any
    tutorialAdminPanel?: { chatId: number; messageId: number }
    tutorialAdminPanelKind?: 'text' | 'media'
    tutorialAdminTextPanel?: { chatId: number; messageId: number }
  }>

const broadcastAlbumTimers = new Map<string, ReturnType<typeof setTimeout>>()

async function showAdminRootMenu(ctx: MyContext, editCurrent = false) {
  ctx.session.adminMode = undefined
  ctx.session.adminPanelInput = undefined
  ctx.session.tutorialAdminInput = undefined

  const kb = new InlineKeyboard()
  if (ctx.from && await hasAdminPermission(ctx.from.id, 'broadcasts.send'))
    kb.text('📢 Рассылка', 'admin:broadcast').row()
  kb.text('✏️ Управление', apCb('menu'))

  if (editCurrent) {
    await ctx
      .editMessageText('Панель администратора', { reply_markup: kb })
      .catch(() => ctx.reply('Панель администратора', { reply_markup: kb }))
    return
  }

  await ctx.reply('Панель администратора', { reply_markup: kb })
}

function broadcastAudienceLabel(draft?: MyContext['session']['broadcastDraft']) {
  return draft?.audience === 'stream' ? `поток #${draft.flowNumber}` : 'все пользователи'
}

function broadcastCancelKeyboard() {
  return new InlineKeyboard()
    .text('‹ Назад', 'admin:broadcast')
    .text('✖️ Отмена', 'admin:broadcast:cancel')
}

async function showBroadcastAudience(ctx: MyContext) {
  ctx.session.adminMode = undefined
  ctx.session.broadcastDraft = undefined
  const kb = new InlineKeyboard()
    .text('👥 Всем пользователям', 'admin:broadcast:all')
    .row()
    .text('📡 Отдельному потоку', 'admin:broadcast:streams')
    .row()
    .text('‹ В админку', 'admin:broadcast:cancel')
  await ctx
    .editMessageText('📢 Кому отправить рассылку?', { reply_markup: kb })
    .catch(() => ctx.reply('📢 Кому отправить рассылку?', { reply_markup: kb }))
}

async function showBroadcastStreams(ctx: MyContext) {
  const streams = await adminGetAllStreams()
  const kb = new InlineKeyboard()
  for (const stream of streams) {
    kb.text(`Поток #${stream.flowNumber}`, `admin:broadcast:stream:${stream.flowNumber}`).row()
  }
  kb.text('‹ Назад', 'admin:broadcast').text('✖️ Отмена', 'admin:broadcast:cancel')
  await ctx
    .editMessageText(streams.length ? 'Выбери поток:' : 'Потоков пока нет.', { reply_markup: kb })
    .catch(() =>
      ctx.reply(streams.length ? 'Выбери поток:' : 'Потоков пока нет.', { reply_markup: kb })
    )
}

async function promptBroadcastMessage(
  ctx: MyContext,
  audience: 'all' | 'stream',
  flowNumber?: number
) {
  ctx.session.adminMode = 'waiting_broadcast'
  ctx.session.broadcastDraft = { audience, flowNumber, messageIds: [] }
  const text =
    `📢 Получатели: ${broadcastAudienceLabel(ctx.session.broadcastDraft)}.\n\n` +
    'Пришли сообщение для черновика. Поддерживаются текст, фото, альбомы, видео, аудио, голосовые, документы, анимации, стикеры и подписи с форматированием.'
  await ctx
    .editMessageText(text, { reply_markup: broadcastCancelKeyboard() })
    .catch(() => ctx.reply(text, { reply_markup: broadcastCancelKeyboard() }))
}

async function showBroadcastDraftControls(ctx: MyContext) {
  const draft = ctx.session.broadcastDraft
  if (!draft?.messageIds.length) return
  ctx.session.adminMode = undefined
  const kb = new InlineKeyboard()
    .text('👁 Предпросмотр', 'admin:broadcast:preview')
    .row()
    .text('➕ Добавить ещё', 'admin:broadcast:add')
    .row()
    .text('✏️ Заменить', 'admin:broadcast:edit')
    .text('✖️ Отмена', 'admin:broadcast:cancel')
  if (process.env.MINI_APP_URL && draft.messageIds.length === 1)
    kb.row().text(draft.includeHub ? 'Убрать кнопку ХАБ' : 'Добавить кнопку «Открыть ХАБ»', 'admin:broadcast:hub')
  await ctx.reply(
    `✅ Черновик сохранён (${draft.messageIds.length > 1 ? `${draft.messageIds.length} сообщений` : '1 сообщение'}).\nПолучатели: ${broadcastAudienceLabel(draft)}.`,
    { reply_markup: kb }
  )
}

async function copyBroadcastDraft(ctx: MyContext, targetChatId: number) {
  const draft = ctx.session.broadcastDraft
  if (!draft?.sourceChatId || !draft.messageIds.length) throw new Error('Черновик пуст')
  if (draft.messageIds.length === 1) {
    const keyboard = draft.includeHub && process.env.MINI_APP_URL ? hubKeyboard() : undefined
    await ctx.api.copyMessage(targetChatId, draft.sourceChatId, draft.messageIds[0], {
      reply_markup: keyboard,
    })
  } else {
    await ctx.api.copyMessages(targetChatId, draft.sourceChatId, draft.messageIds)
  }
}

async function getBroadcastRecipients(draft: NonNullable<MyContext['session']['broadcastDraft']>) {
  if (draft.audience === 'stream') return adminGetUserIdsInStream(draft.flowNumber!)
  const users = await UserModel.find({ reg: 'done' }).select({ telegramId: 1, _id: 0 }).lean()
  return users.map((user) => user.telegramId)
}

async function handleBroadcastCallback(ctx: MyContext, data: string) {
  if (!ctx.from || !(await hasAdminPermission(ctx.from.id, 'broadcasts.send'))) return
  if (data === 'admin:broadcast:all') return promptBroadcastMessage(ctx, 'all')
  if (data === 'admin:broadcast:streams') return showBroadcastStreams(ctx)
  if (data.startsWith('admin:broadcast:stream:')) {
    return promptBroadcastMessage(ctx, 'stream', Number(data.split(':')[3]))
  }
  if (data === 'admin:broadcast:cancel') {
    ctx.session.broadcastDraft = undefined
    return showAdminRootMenu(ctx, true)
  }
  const draft = ctx.session.broadcastDraft
  if (!draft?.messageIds.length) return ctx.reply('Черновик не найден. Начни рассылку заново.')
  if (data === 'admin:broadcast:edit') {
    return promptBroadcastMessage(ctx, draft.audience, draft.flowNumber)
  }
  if (data === 'admin:broadcast:hub' && process.env.MINI_APP_URL &&
      draft.messageIds.length === 1 && !draft.isSending) {
    draft.includeHub = !draft.includeHub
    return showBroadcastDraftControls(ctx)
  }
  if (data === 'admin:broadcast:add') {
    draft.includeHub = false
    if (draft.messageIds.length >= 100) {
      return ctx.reply('В одном черновике уже максимум — 100 сообщений.')
    }
    draft.mediaGroupId = undefined
    ctx.session.adminMode = 'waiting_broadcast'
    return ctx.reply('Пришли следующее сообщение или альбом для этого же черновика.', {
      reply_markup: broadcastCancelKeyboard(),
    })
  }
  if (data === 'admin:broadcast:preview') {
    await ctx.reply('👁 Так рассылка будет выглядеть у получателя:')
    await copyBroadcastDraft(ctx, ctx.chat!.id)
    const recipients = await getBroadcastRecipients(draft)
    const kb = new InlineKeyboard()
      .text(`🚀 Отправить (${recipients.length})`, 'admin:broadcast:send')
      .row()
      .text('➕ Добавить ещё', 'admin:broadcast:add')
      .row()
      .text('✏️ Заменить', 'admin:broadcast:edit')
      .text('✖️ Отмена', 'admin:broadcast:cancel')
    await ctx.reply(`Получатели: ${broadcastAudienceLabel(draft)} — ${recipients.length}.`, {
      reply_markup: kb,
    })
    return
  }
  if (data === 'admin:broadcast:send') {
    if (draft.isSending) {
      await ctx.answerCallbackQuery({ text: 'Рассылка уже выполняется' }).catch(() => {})
      return
    }
    draft.isSending = true
    const recipients = await getBroadcastRecipients(draft)
    await ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => {})
    await ctx.reply(`⏳ Начинаю рассылку для ${recipients.length} пользователей...`)
    let success = 0
    let failed = 0
    for (const telegramId of recipients) {
      try {
        await copyBroadcastDraft(ctx, telegramId)
        success++
      } catch (error) {
        failed++
        console.error(`Broadcast delivery failed for ${telegramId}:`, error)
      }
      // Альбом считается несколькими сообщениями и сильнее расходует лимит Telegram.
      await new Promise((resolve) => setTimeout(resolve, 40 * draft.messageIds.length))
    }
    ctx.session.broadcastDraft = undefined
    ctx.session.adminMode = undefined
    await ctx.reply(`✅ Рассылка завершена\n\nОтправлено: ${success}\nОшибок: ${failed}`)
  }
}

export function registerHandlers(bot: Bot<MyContext>, channel: 'telegram' | 'web' = 'telegram') {
  bot.api.config.use(telegramDeliveryFallback)
  if(channel==='telegram')auditLogService.setTelegramApi(bot.api)
  initScreens()

  if (channel === 'telegram') bot.on(['message', 'edited_message'], async (ctx, next) => {
    const message = ctx.message ?? ctx.editedMessage
    if (!message || !isLibrarySender(message)) return next()
    await syncPack(message, ctx.update.update_id, ctx.api)
  })

  bot.on('chat_join_request', async (ctx) => {
    try {
      await handleProductJoinRequest(ctx.api, ctx.chatJoinRequest.chat.id, ctx.chatJoinRequest.from.id)
    } catch (error) {
      console.error('Product chat join request check failed:', error)
      // The request stays pending if the database or Telegram is unavailable.
    }
  })

  bot.on('chat_member', async (ctx) => {
    const update = ctx.chatMember
    const oldMember = update.old_chat_member
    const newMember = update.new_chat_member
    const wasIn = ['creator', 'administrator', 'member'].includes(oldMember.status) ||
      (oldMember.status === 'restricted' && oldMember.is_member)
    const isIn = ['creator', 'administrator', 'member'].includes(newMember.status) ||
      (newMember.status === 'restricted' && newMember.is_member)
    if (wasIn || !isIn || ['creator', 'administrator'].includes(newMember.status)) return
    try {
      await handleProductMemberJoined(ctx.api, update.chat.id, newMember.user.id)
    } catch (error) {
      console.error('Product chat entrant check failed:', error)
    }
  })

  if (channel === 'telegram') bot.use(
    session<MyContext['session'], Context>({
      initial: () => ({
        payment: null,
        isExtension: false,
      }),
      // В группах состояние должно быть отдельным для каждого администратора.
      // Иначе ввод одного сотрудника в админ-панели перехватит сообщение другого.
      getSessionKey: (ctx) =>
        ctx.chat?.id && ctx.from?.id ? `${ctx.chat.id}:${ctx.from.id}` : undefined,
    })
  )

  bot.use(async (ctx, next) => {
    if (ctx.message?.text?.startsWith('/') && ctx.session) ctx.session.teamInput = undefined
    if (ctx.chat?.type === 'private' && ctx.message?.text?.startsWith('/') && ctx.session.supportDraft) {
      ctx.session.supportDraft = undefined
      ctx.session.inSupportMode = false
    }
    return next()
  })

  if (channel === 'telegram') bot.use(async (ctx, next) => {
    if (ctx.chat?.type === 'private' && ctx.from && ctx.from.id === ctx.chat.id)
      await syncUsername(ctx.from.id, ctx.from.username).catch(() => console.warn('Username update failed'))
    if (ctx.chat?.type !== 'private' || ctx.from?.id !== ctx.chat.id || !(ctx.message || ctx.callbackQuery))
      return next()
    const telegramId = ctx.from.id
    const at = ctx.message ? new Date(ctx.message.date * 1000) : new Date()
    // /start can create the profile during the handler.
    try {
      await next()
    } finally {
      await UserModel.updateOne({ telegramId }, { $max: { lastBotActivityAt: at } }, { timestamps: false })
        .catch(() => console.warn('Bot activity update failed'))
    }
  })

  bot.command('start', async (ctx) => {
    const payload = ctx.match
    const userId = ctx.from.id
    if (typeof payload === 'string' && payload.startsWith('dm_')) {
      if (channel !== 'telegram' || ctx.chat.type !== 'private') return
      const target = Number(/^dm_([1-9]\d{0,15})$/.exec(payload)?.[1])
      if (!await canContact(userId, target)) return ctx.reply('Контакт недоступен.')
      const contact = await UserModel.findOne({ telegramId: target }).select('fio').lean()
      return ctx.reply([contact?.fio, 'ID ' + target].filter(Boolean).join(' · '), {
        reply_markup: new InlineKeyboard().url('Открыть профиль', 'tg://user?id=' + target),
      })
    }
    const ticket = typeof payload === 'string' && payload.startsWith('web_') ? payload.slice(4) : null
    if (ticket !== null) {
      if (channel !== 'telegram' || ctx.chat.type !== 'private') return
      if (!/^[\w-]{43}$/.test(ticket) || !(await pendingLogin(ticket))) {
        await ctx.reply('Запрос уже использован или истёк. Начни вход на сайте заново.')
        return
      }
      if (await UserModel.exists({ telegramId: userId, reg: 'done' })) {
        await sendLoginCode(ctx, ticket)
        return
      }
      ctx.session.webLogin = ticket
      await ctx.reply('Заверши регистрацию в ХАБ. После подтверждения данных сюда придёт код для сайта.')
    }
    await clearInputMode(userId)

    const profile = await getOrCreateUser(userId)
    if (payload === 'hub' && profile.reg === 'done' && ctx.chat.type === 'private' && process.env.MINI_APP_URL) {
      await ctx.reply('Твой кабинет ХАБ', { reply_markup: hubKeyboard() })
      return
    }
    await bindKnownUser(userId)
    if (profile.createdAt && Date.now() - new Date(profile.createdAt).getTime() < 10_000) {
      const first = await UserModel.updateOne(
        { telegramId: userId, firstStartLoggedAt: null },
        { $set: { firstStartLoggedAt: new Date() } }
      )
      if (first.modifiedCount) await recordOperationalEvent({
        type: 'user.first_started', actorType: 'user', actorTelegramId: userId, targetUserId: userId,
      })
    }

    if (payload && typeof payload === 'string' && payload.startsWith('join_')) {
      const code = payload.replace('join_', '')

      const { validateInvite } = await import('./services/teamInvite.service.js')
      const check = await validateInvite(code, userId)

      if (!check.ok) {
        const reasonText: Record<string, string> = {
          not_found: '❌ Приглашение не найдено.',
          used: '❌ Эта ссылка уже была использована.',
          expired: '❌ Срок действия старой ссылки истёк.',
          team_not_found: '❌ Команда не найдена.',
        }

        await ctx.reply(reasonText[check.reason] || '❌ Приглашение недействительно.')
        // не return — продолжаем обычный /start ниже
      } else if (profile.reg === 'done') {
        await UserModel.updateOne({ telegramId: userId }, { pendingInviteCode: code })
        goTo(userId, 'team_invite')
        await renderScreen(ctx, userId, 'team_invite', code, { forceNew: true })
        return
      } else {
        await ctx.reply('Сначала зарегистрируйтесь в ХАБе. Затем попросите администратора команды выбрать вас в списке участников.')
      }
    }

    if (typeof payload === 'string' && payload.startsWith('pr_')) {
      const campaignId = payload.slice(3)
      if (profile.reg === 'done') {
        await showRenewalEntry(ctx, campaignId)
        return
      }
      await UserModel.updateOne({ telegramId: userId }, { $set: { pendingProPresenterRenewalId: campaignId } })
      await ctx.reply('После регистрации бот вернёт вас к продлению ProPresenter.')
    }
    if (typeof payload === 'string' && payload.startsWith('prsup_') && profile.reg === 'done') {
      await startSupportFlow(ctx)
      return
    }

    if (profile.reg === 'done') {
      await ctx.reply('✅ Вы уже зарегистрированы в ХАБе.')
      goHome(userId)
      await renderScreen(ctx, userId, 'main', undefined, { forceNew: true })
      return
    }

    const kb = new InlineKeyboard().text('СТАРТ', 'sub:check').style('success')
    const text = 'Привет! 🙂 Добро пожаловать в ХАБ 🟢\n\nНажми "СТАРТ", чтобы продолжить 🔵'

    await ctx.replyWithPhoto(ONBOARDING_ASSET, {
      caption: text,
      caption_entities: [
        {
          offset: text.indexOf('🙂'),
          length: 2,
          type: 'custom_emoji',
          custom_emoji_id: '5463249828450424568',
        },
        {
          offset: text.indexOf('🟢'),
          length: 2,
          type: 'custom_emoji',
          custom_emoji_id: '5379559474405092361',
        },
        {
          offset: text.indexOf('🔵'),
          length: 2,
          type: 'custom_emoji',
          custom_emoji_id: '5470177992950946662',
        },
      ],
      reply_markup: kb,
    })
  })

  bot.command('threadid', async (ctx) => {
    if (!isAdmin(ctx.from.id)) return
    await ctx.reply(`Thread ID: ${ctx.message.message_thread_id || 'нет (это не топик)'}`)
  })

  bot.command('bind_stream', async (ctx) => {
    if (!ctx.from || !(await hasAdminPermission(ctx.from.id, 'streams.edit'))) return
    if (!['group', 'supergroup'].includes(ctx.chat.type)) {
      await ctx.reply('Эту команду нужно отправить внутри чата нужного потока.')
      return
    }
    const flowNumber = Number(String(ctx.match || '').trim())
    try {
      const stream = await bindStreamChat(flowNumber, ctx.chat.id)
      await ctx.reply(`✅ Этот чат привязан к потоку №${stream.flowNumber}. Опрос будет отправлен только после запуска администратором в карточке потока.`)
    } catch (error) {
      await ctx.reply(error instanceof Error ? error.message : 'Не удалось привязать чат')
    }
  })

  bot.command('main', async (ctx) => {
    await clearInputMode(ctx.from.id)
    goHome(ctx.from.id)
    await renderScreen(ctx, ctx.from.id, 'main', undefined, { forceNew: true })
  })

  bot.command('profile', async (ctx) => {
    await clearInputMode(ctx.from.id)
    goTo(ctx.from.id, 'profile')
    await renderScreen(ctx, ctx.from.id, 'profile', undefined, { forceNew: true })
  })

  bot.command('team_list', async (ctx) => {
    await clearInputMode(ctx.from.id)
    goTo(ctx.from.id, 'team_list')
    await renderScreen(ctx, ctx.from.id, 'team_list', undefined, { forceNew: true })
  })

  bot.command('support', async (ctx) => {
    await clearInputMode(ctx.from.id)
    await startSupportFlow(ctx)
  })

  bot.command('admin', async (ctx) => {
    if (!(await hasAdminAccess(ctx.from.id))) return
    await showAdminRootMenu(ctx)
  })

  bot.command('pr_date', async (ctx) => {
    if (!(await hasAdminPermission(ctx.from.id, 'streams.edit'))) return
    const match = String(ctx.match || '').trim().match(/^([a-f\d]{24})\s+(\d{2})\.(\d{2})\.(\d{4})$/i)
    if (!match) return ctx.reply('Формат: /pr_date ID_СБОРА ДД.ММ.ГГГГ')
    const [, campaignId, day, month, year] = match
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 23, 59, 59, 999))
    if (date.getUTCDate() !== Number(day) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCFullYear() !== Number(year)) {
      return ctx.reply('Дата некорректна')
    }
    try {
      const campaign = await setRenewalTargetDate(campaignId, date)
      await syncRenewalSummary(ctx.api, campaignId)
      await ctx.reply(`✅ Для потока №${campaign.flowNumber} установлена дата ${date.toLocaleDateString('ru-RU', { timeZone: 'UTC' })}. После оплаты всех мест подтвердите продление.`)
    } catch (error) {
      await ctx.reply(error instanceof Error ? error.message : 'Не удалось установить дату')
    }
  })

  // ====================== CALLBACK QUERY ======================
  bot.on('callback_query:data', async (ctx) => {
    const data = ctx.callbackQuery.data
    ctx.session.teamInput = undefined
    if (channel === 'telegram' && data.startsWith('team:')) {
      await handleTeamTools(ctx, data)
      await ctx.answerCallbackQuery().catch(() => {})
      return
    }
    if (data.startsWith('chat_access:')) {
      await ctx.answerCallbackQuery({ text: 'Откройте экран команды заново — кнопки чатов обновились.', show_alert: true })
      return
    }
    if (data !== 'ap:tuts' && !data.startsWith('ap:tuts:')) ctx.session.tutorialAdminInput = undefined
    if (!data.startsWith('dv:') && ctx.session.deviceDraft) ctx.session.deviceDraft = undefined
    if (ctx.session.propWaitlistDraft && !data.includes('prop_waitlist_count_') && !data.includes('prop_no_stream_confirm')) ctx.session.propWaitlistDraft = undefined
    if (ctx.session.supportDraft && !data.startsWith('s2:') && !data.startsWith('support:')) {
      ctx.session.supportDraft = undefined
      ctx.session.inSupportMode = false
    }
    if (await handleYandex360Callback(ctx, data)) return
    if (await handleDeviceCallback(ctx, data)) return
    if (await handleRenewalCallback(ctx, data)) return
    if (await handleAdminPanelCallback(ctx, data)) return

    const userId = ctx.from?.id
    if (!userId) return

    const ack = async () => {
      try {
        await ctx.answerCallbackQuery()
      } catch {}
    }

    console.log('callback data:', data)

    const message = ctx.callbackQuery.message

    const conversationAction = parseConversationCallback(data)
    if (conversationAction) {
      try {
        if (conversationAction.action === 'open' && conversationAction.contextId) {
          await openConversation(ctx, conversationAction.value as ConversationType, conversationAction.contextId)
          await ctx.answerCallbackQuery({ text: 'Режим общения включён' })
        } else if (conversationAction.action === 'close') {
          const result = await closeConversation(ctx, conversationAction.value)
          await ctx.answerCallbackQuery({ text: result.applied ? 'Обращение завершено' : 'Обращение уже завершено' })
        } else if (conversationAction.action === 'reopen') {
          const result = await reopenConversation(ctx, conversationAction.value)
          await ctx.answerCallbackQuery({ text: result.applied ? 'Обращение возобновлено' : 'Обращение уже открыто' })
        }
      } catch (error) {
        await ctx.answerCallbackQuery({ text: error instanceof Error ? error.message : 'Ошибка обращения', show_alert: true })
      }
      return
    }

    if (data.startsWith('renew:')) {
      if (!isAdmin(userId)) {
        await ctx.answerCallbackQuery({ text: 'Нет прав', show_alert: true })
        return
      }

      const parts = data.split(':')
      const kind = parts[1]
      const expectedToken = parts.at(-1)
      let label = ''
      let newExpiry: Date

      if (kind === 'f') {
        const flowNumber = Number(parts[2])
        await ctx.answerCallbackQuery({ text: 'Продление ProPresenter теперь подтверждается в карточке потока.', show_alert: true })
        await ctx.reply(`Откройте карточку потока №${flowNumber}:`, {
          reply_markup: new InlineKeyboard().text('📡 Открыть поток', apCb('stream', flowNumber)),
        })
        return
      } else if (kind === 't') {
        const [, , teamId, productId] = parts
        const team = await getTeamById(teamId)
        if (!team) {
          await ctx.answerCallbackQuery({ text: 'Команда не найдена', show_alert: true })
          return
        }
        const subscription = team.subscriptions.get(productId)
        if (
          !subscription?.expiresAt ||
          subscription.expiresAt.toISOString().slice(0, 10).replaceAll('-', '') !== expectedToken
        ) {
          await ctx.answerCallbackQuery({
            text: 'Уже продлено или дата изменена',
            show_alert: true,
          })
          return
        }
        newExpiry = await adminExtendTeamSub(teamId, productId, 1, userId)
        label = `${getProduct(productId)?.name || productId}, команда «${team.name}»`
      } else {
        await ctx.answerCallbackQuery({ text: 'Неверная кнопка', show_alert: true })
        return
      }

      await ctx.editMessageReplyMarkup({ reply_markup: undefined }).catch(() => {})
      await ctx.reply(`✅ ${label} продлена до ${newExpiry.toLocaleDateString('ru-RU', { timeZone: 'UTC' })}`)
      await ctx.answerCallbackQuery({ text: 'Продлено на 1 год' })
      return
    }

    if (data.startsWith('support:profile:')) {
      if (ctx.chat?.id !== SUPPORT_GROUP_ID || !isAdmin(userId)) {
        await ctx.answerCallbackQuery({ text: 'Недостаточно прав', show_alert: true })
        return
      }
      const targetUserId = Number(data.slice('support:profile:'.length))
      await showAdminUserCard(ctx, targetUserId)
      await ctx.answerCallbackQuery()
      return
    }

    if (data.startsWith('support:team:')) {
      if (ctx.chat?.id !== SUPPORT_GROUP_ID || !isAdmin(userId)) {
        await ctx.answerCallbackQuery({ text: 'Недостаточно прав', show_alert: true })
        return
      }
      const teamId = data.slice('support:team:'.length)
      await showAdminTeamCard(ctx, teamId)
      await ctx.answerCallbackQuery()
      return
    }

    if (await handleSupportFlowCallback(ctx, data)) return

    if (data === 'support:close:user') {
      const ticket = await closeOpenTicketForUser(ctx.api, userId)
      ctx.session.inSupportMode = false
      ctx.session.supportDraft = undefined
      ctx.session.supportThreadId = undefined
      await ctx.answerCallbackQuery({
        text: ticket ? 'Обращение завершено' : 'Активных обращений нет',
      })
      const closedText = ticket
        ? 'Обращение завершено. Спасибо за обращение! Если понадобится помощь — откройте новое обращение.'
        : 'У вас сейчас нет активного обращения.'
      if (!(await markSupportUiClosed(ctx, closedText))) await ctx.reply(closedText)
      return
    }

    if (data.startsWith('support:close:')) {
      if (
        ctx.chat?.id !== SUPPORT_GROUP_ID ||
        !(await hasAdminPermission(userId, 'support.manage'))
      ) {
        await ctx.answerCallbackQuery({ text: 'Недостаточно прав', show_alert: true })
        return
      }
      const ticketId = data.slice('support:close:'.length)
      const ticket = await closeSupportTicket(ctx.api, ticketId, 'admin')
      await ctx.answerCallbackQuery({ text: ticket ? 'Обращение завершено' : 'Уже завершено' })
      if (ticket && ctx.session.supportPanelMessageId) {
        await ctx.api
          .deleteMessage(SUPPORT_GROUP_ID, ctx.session.supportPanelMessageId)
          .catch(() => {})
        ctx.session.supportPanelMessageId = undefined
      }
      return
    }

    if (data.startsWith('support:reopen:')) {
      if (
        ctx.chat?.id !== SUPPORT_GROUP_ID ||
        !(await hasAdminPermission(userId, 'support.manage'))
      ) {
        await ctx.answerCallbackQuery({
          text: '⛔ Недостаточно прав для выполнения этого действия.',
          show_alert: true,
        })
        return
      }
      const ticketId = data.slice('support:reopen:'.length)
      const ticket = await reopenSupportTicket(ctx.api, ticketId, userId)
      await ctx.answerCallbackQuery({
        text: ticket ? 'Обращение возобновлено' : 'Обращение уже открыто',
      })
      return
    }

    //Редактирование поля
    if (data === 'edit_registration') {
      await handleEditRegistration(ctx)
      await ctx.answerCallbackQuery()
      return
    }

    if (data === 'edit_registration_back') {
      await handleEditRegistrationBack(ctx, userId)
      await ctx.answerCallbackQuery()
      return
    }

    if (data.startsWith('edit_field:')) {
      const field = data.split(':')[1]
      await handleEditField(ctx, field)
      await ctx.answerCallbackQuery()
      return
    }

    if (data === 'confirm_registration') {
      await ack()
      await handleConfirmRegistration(ctx, userId)
      return
    }

    if (data === 'admin:root') {
      if (!(await hasAdminAccess(userId))) {
        await ctx.answerCallbackQuery({ text: 'Нет доступа', show_alert: true })
        return
      }
      await showAdminRootMenu(ctx, true)
      await ctx.answerCallbackQuery().catch(() => {})
      return
    }

    if (data === 'admin:broadcast') {
      if (!(await hasAdminPermission(userId, 'broadcasts.send'))) {
        await ctx.answerCallbackQuery({ text: 'Нет доступа', show_alert: true })
        return
      }
      await showBroadcastAudience(ctx)
      await ctx.answerCallbackQuery()
      return
    }

    if (data.startsWith('admin:broadcast:')) {
      await handleBroadcastCallback(ctx, data)
      await ctx.answerCallbackQuery().catch(() => {})
      return
    }

    const parsed = parseCb(data)
    const paymentDecision = parsed && ['accept', 'reject', 'cart_accept', 'cart_reject', 'payment_reject_reason',
      'payment_reject_custom', 'payment_reject_back', 'payment_retry', 'payment_undo_confirm', 'payment_undo'].includes(parsed.a)
    if (paymentDecision || data.startsWith('verify:')) {
      const permission = paymentDecision ? 'payments.manage' : 'users.edit'
      if (ctx.chat?.id !== ADMIN_GROUP_ID || !(await hasAdminPermission(userId, permission))) {
        await ctx.answerCallbackQuery({ text: 'Недостаточно прав', show_alert: true })
        return
      }
    }

    // ===== VERIFY FLOW =====
    if (data.startsWith('verify:')) {
      const [, type, userIdStr] = data.split(':')
      const targetUserId = Number(userIdStr)

      if (!targetUserId) return

      const user = await getOrCreateUser(targetUserId)

      if (type === 'reject') {
        await ctx.api.sendMessage(targetUserId, '❌ Ваши данные не прошли проверку')
        await ctx.answerCallbackQuery({ text: 'Отклонено' })
        return
      }
      if (type === 'reject_prop') {
        await UserModel.updateOne(
          { telegramId: targetUserId },
          {
            'subscriptions.propresenter.status': 'none',
            'subscriptions.propresenter.flow': undefined,
          }
        )

        await ctx.api.sendMessage(
          targetUserId,
          '❌ Поток ProPresenter не прошёл проверку\nСвяжитесь с админом для уточнения! \n\n Чтобы вернуться в профиль - нажмите /profile'
        )

        const updatedUser = await getOrCreateUser(targetUserId)

        await ctx.api.editMessageReplyMarkup(message.chat.id, message.message_id, {
          reply_markup: buildAdminKeyboard(updatedUser, targetUserId),
        })

        await ctx.answerCallbackQuery({ text: 'Отклонено' })
        return
      }
      if (type === 'reject_content') {
        await UserModel.updateOne(
          { telegramId: targetUserId },
          {
            'subscriptions.content.status': 'none',
            'subscriptions.content.expiresAt': undefined,
          }
        )

        await ctx.api.sendMessage(
          targetUserId,
          '❌ Контент не прошёл проверку\nСвяжитесь с админом для уточнения! \n\n Чтобы вернуться в профиль - нажмите /profile'
        )

        const updatedUser = await getOrCreateUser(targetUserId)

        await ctx.api.editMessageReplyMarkup(message.chat.id, message.message_id, {
          reply_markup: buildAdminKeyboard(updatedUser, targetUserId),
        })

        await ctx.answerCallbackQuery({ text: 'Отклонено' })
        return
      }

      if (type === 'prop') {
        const flow = user.subscriptions?.propresenter?.flow
        const flowData = await ProPresenterStreamModel.findOne({ flowNumber: Number(flow) })

        if (!flowData) {
          await ctx.answerCallbackQuery({ text: 'Поток не найден' })
          return
        }

        await UserModel.updateOne(
          { telegramId: targetUserId },
          {
            'subscriptions.propresenter.status': 'active',
            'subscriptions.propresenter.email': flowData.email,
            'subscriptions.propresenter.password': flowData.password,
            'subscriptions.propresenter.chatFlow': flowData.chatLink,
            'subscriptions.propresenter.expiresAt': flowData.expiresAt,
          }
        )

        await ctx.api.sendMessage(
          targetUserId,
          `✅ ProPresenter подтверждён! \n\n Чтобы вернуться в профиль - нажмите /profile`
        )

        await ctx.answerCallbackQuery({ text: 'ProPresenter активирован' })
      }

      if (type === 'content') {
        await UserModel.updateOne(
          { telegramId: targetUserId },
          {
            'subscriptions.content.status': 'active',
          }
        )

        await ctx.api.sendMessage(
          targetUserId,
          '✅ Подписка "Контент для экранов" подтверждена \n\n Чтобы вернуться в профиль - нажмите /profile'
        )

        await ctx.answerCallbackQuery({ text: 'Контент активирован' })
      }

      const updatedUser = await getOrCreateUser(targetUserId)

      await ctx.api.editMessageReplyMarkup(message.chat.id, message.message_id, {
        reply_markup: buildAdminKeyboard(updatedUser, targetUserId),
      })
    }

    // Админ-кнопки
    if (message && message.message_thread_id) {
      if (parsed) {
        const caption = message.caption || message.text || ''

        const userIdMatch = caption.match(/ID:\s*`?(\d+)`?/i) || caption.match(/\(ID:\s*(\d+)\)/i)
        if (!userIdMatch) {
          await ctx.answerCallbackQuery({ text: 'ID не найден' })
          return
        }

        const targetUserId = Number(userIdMatch[1])

        if (parsed.a === 'accept') {
          await handleAdminAccept(ctx, parsed.p as string, caption, message.message_id)
          return
        }

        if (parsed.a === 'reject') {
          await handleAdminReject(ctx, caption, message.message_id, String(parsed.p || ''))
          return
        }
        if (parsed.a === 'prop_verify_accept') {
          await handlePropVerifyAccept(ctx, String(parsed.p), caption, message.message_id)
          return
        }

        if (parsed.a === 'prop_verify_reject') {
          await handlePropVerifyReject(ctx, String(parsed.p), caption, message.message_id)
          return
        }
        if (parsed.a === 'prop_verify_change') {
          await handlePropVerifyChange(ctx, String(parsed.p), message.message_id)
          return
        }
        if (parsed.a === 'prop_verify_change_back') {
          await handlePropVerifyChangeBack(ctx, String(parsed.p))
          return
        }
        if (parsed.a === 'prop_verify_reject_confirm') {
          await handlePropVerifyRejectConfirm(ctx, String(parsed.p))
          return
        }
      }
    }

    if (data === 'sub:check') {
      await showSubscribeScreen(ctx)
      await ctx.answerCallbackQuery()
      return
    }

    if (data === 'subscribe:check') {
      await handleSubscribeCheck(ctx)
      return
    }

    // Онбординг
    if (isOnboardingCallback(data)) {
      const profile = await getOrCreateUser(userId)
      if (profile.reg === 'done') {
        await ctx.reply('✅ Вы уже зарегистрированы в ХАБе.')
        goHome(userId)
        await renderScreen(ctx, userId, 'main', undefined, { forceNew: true })
        await ack()
        return
      }

      const onboardingParsed = parseOnboardingCallback(data)
      if (!onboardingParsed) return await ack()

      if (onboardingParsed.type === 'confirm') {
        await startRegistration(ctx, userId)
        await ack()
        return
      }

      await ctx.editMessageMedia({
        type: 'photo',
        media: ONBOARDING_ASSET,
        caption: getOnboardingCaption(onboardingParsed.step || 0),
        parse_mode: 'Markdown',
      })
      await ctx.editMessageReplyMarkup({
        reply_markup: getOnboardingKeyboard(onboardingParsed.step || 0),
      })
      await ack()
      return
    }

    if (!parsed) {
      await ack()
      return
    }

    // if (parsed.a === 'end_support') {
    //   ctx.session.inSupportMode = false
    //   ctx.session.supportThreadId = undefined
    //   await ctx.reply('✅ Диалог с поддержкой завершён.\n\nНапиши /main чтобы вернуться в меню.')
    //   await ack()
    //   return
    // }

    // if (ctx.session.inSupportMode) {
    //   await ctx.answerCallbackQuery({ text: 'Вы в чате поддержки' })
    //   await ack()
    //   return
    // }

    if (parsed.a === 'create_team') {
      await handleCreateTeamStart(ctx, userId)
      await ack()
      return
    }

    if (parsed.a === 'accept_team_invite' && parsed.p) {
      await handleAcceptTeamInvite(ctx, userId, String(parsed.p))
      return
    }

    if (parsed.a === 'decline_team_invite' && parsed.p) {
      await handleDeclineTeamInvite(ctx, userId, String(parsed.p))
      return
    }

    if (parsed.a === 'own' && parsed.p) {
      try {
        const [teamId, targetText] = String(parsed.p).split(':')
        await transferTeamOwnership(teamId, userId, Number(targetText))
        goTo(userId, 'team_members', teamId)
        await renderScreen(ctx, userId, 'team_members', teamId)
        await ctx.answerCallbackQuery({ text: 'Права администратора переданы' })
      } catch (error) {
        await ctx.answerCallbackQuery({ text: error instanceof Error ? error.message : 'Не удалось передать права администратора', show_alert: true })
      }
      return
    }

    if (parsed.a === 'prop_no_stream' && parsed.p) {
      await handlePropNoStream(ctx, userId, String(parsed.p))
      await ack()
      return
    }

    if (parsed.a === 'prop_has_stream' && parsed.p) {
      await handlePropHasStream(ctx, userId, String(parsed.p))
      await ack()
      return
    }

    if (parsed.a === 'prop_select_stream' && parsed.p) {
      await handlePropSelectStream(ctx, userId, String(parsed.p))
      await ack()
      return
    }

    if (parsed.a === 'prop_confirm_stream' && parsed.p) {
      await handlePropConfirmStream(ctx, userId, String(parsed.p))
      return
    }

    if (parsed.a === 'prop_no_stream_confirm' && parsed.p) {
      await handlePropNoStreamConfirm(ctx, userId, String(parsed.p))
      return
    }
    if (parsed.a === 'prop_waitlist_count_yes' && parsed.p) {
      await handlePropWaitlistCountChoice(ctx, String(parsed.p), true)
      return
    }
    if (parsed.a === 'prop_waitlist_count_no' && parsed.p) {
      await handlePropWaitlistCountChoice(ctx, String(parsed.p), false)
      return
    }

    if (parsed.a === 'content_chat') {
      await handleContentChat(ctx, userId, parsed)
      return
    }

    // Обычная навигация + оплата
    if (parsed.a === 'open' && parsed.s) {
      if (parsed.s === 'add_volunteer') {
        const teamId = typeof parsed.p === 'string' ? parsed.p : ''
        const team = teamId ? await getTeamById(teamId) : null

        if (!team || team.ownerId !== userId) {
          await ctx.answerCallbackQuery({ text: 'Нет прав для этой команды', show_alert: true })
          return
        }
      }

      await handleOpen(ctx, userId, parsed)
      await ack()
      return
    }

    if (parsed.a === 'back') {
      await handleBack(ctx, userId)
      await ack()
      return
    }

    if (parsed.a === 'home') {
      await handleHome(ctx, userId)
      await ack()
      return
    }

    if (parsed.a === 'pay_product' && parsed.p) {
      const [productId, teamId] = String(parsed.p).split(':')
      await handlePayProduct(ctx, userId, productId, teamId, undefined, parsed.m === 'later')
      await ack()
      return
    }

    if (parsed.a === 'pay_method' && parsed.m) {
      ctx.session.payment = { ...ctx.session.payment, method: parsed.m }

      if (parsed.m === 'rub') {
        goTo(userId, 'rub_methods')
        await renderScreen(ctx, userId, 'rub_methods', null, ctx)
      } else if (parsed.m === 'crypto') {
        goTo(userId, 'crypto_payment')
        await renderScreen(ctx, userId, 'crypto_payment')
      }
      await ack()
      return
    }

    if (parsed.a === 'pay_product' && parsed.p) {
      const [productId, teamId] = String(parsed.p).split(':')
      await handlePayProduct(ctx, userId, productId, teamId, undefined, parsed.m === 'later')
      await ack()
      return
    }

    if (parsed.a === 'pay_method' && parsed.m) {
      await handlePayMethod(ctx, userId, parsed.m)
      await ack()
      return
    }

    if (parsed.a === 'rub_type' && parsed.m) {
      await handleRubType(ctx, userId, parsed.m)
      await ack()
      return
    }

    if (parsed.a === 'rub_card_type' && parsed.m) {
      await handleRubCardType(ctx, userId, parsed.m)
      await ack()
      return
    }

    if (parsed.a === 'rub_bank' && parsed.m) {
      await handleRubBank(ctx, userId, parsed.m)
      await ack()
      return
    }

    if (parsed.a === 'crypto_network' && parsed.m) {
      await handleCryptoNetwork(ctx, userId, parsed.m)
      await ack()
      return
    }

    if (parsed.a === 'crypto_selected' && parsed.m) {
      await handleCryptoSelected(ctx, userId, parsed.m)
      await ack()
      return
    }

    if (parsed.a === 'paid') {
      await handlePaid(ctx)
      await ack()
      return
    }

    if (parsed.a === 'add_to_cart' && parsed.p) {
      const [productId, teamId] = String(parsed.p).split(':')
      await handleAddToCart(ctx, userId, productId, teamId)
      return
    }

    if (parsed.a === 'remove_from_cart' && parsed.p) {
      await handleRemoveFromCart(ctx, userId, String(parsed.p))
      await ack()
      return
    }

    if (parsed.a === 'checkout_cart' && parsed.p) {
      await handleCheckoutCart(ctx, userId, String(parsed.p))
      await ack()
      return
    }

    if (parsed.a === 'cart_accept' && parsed.p) {
      await handleCartAccept(ctx, String(parsed.p))
      return
    }

    if (parsed.a === 'cart_reject' && parsed.p) {
      await handleCartReject(ctx, String(parsed.p))
      return
    }

    if (parsed.a === 'payment_reject_reason' && parsed.p) {
      await handlePaymentRejectReason(ctx, String(parsed.p))
      return
    }

    if (parsed.a === 'payment_reject_custom' && parsed.p) {
      await startCustomPaymentReject(ctx, String(parsed.p))
      return
    }

    if (parsed.a === 'payment_reject_back' && parsed.p) {
      await handlePaymentRejectBack(ctx, String(parsed.p))
      return
    }

    if (parsed.a === 'payment_retry' && parsed.p) {
      await handlePaymentRetry(ctx, String(parsed.p))
      return
    }

    if (parsed.a === 'payment_undo_confirm' && parsed.p) {
      await handlePaymentUndoConfirm(ctx, String(parsed.p))
      return
    }

    if (parsed.a === 'payment_undo' && parsed.p) {
      await handlePaymentUndo(ctx, String(parsed.p))
      return
    }

    await ack()

    if (parsed.a === 'add_volunteer_contact') {
      await ctx.reply('Нажмите на кнопку ниже и выберите участника:', {
        reply_markup: {
          keyboard: [
            [
              {
                text: '📱 Выбрать участника',
                request_users: {
                  request_id: 1,
                  user_is_bot: false, // не боты
                  max_quantity: 1,
                },
              },
            ],
          ],
          resize_keyboard: true,
          one_time_keyboard: true,
        },
      })

      ctx.session.waitingForVolunteer = true

      await ack()
      return
    }
  })

  bot.on('message', async (ctx, next) => {
    if (channel === 'telegram' && await relayQuotedSupportReply(ctx)) return
    if (await guardSupportSelection(ctx)) return
    return next()
  })

  bot.on('message', async (ctx, next) => {
    if (await handleTutorialAdminMessage(ctx)) return
    return next()
  })

  // Черновик рассылки должен перехватываться до более узких text/photo handlers.
  bot.on('message', async (ctx, next) => {
    if (!ctx.from || ctx.session.adminMode !== 'waiting_broadcast') return next()
    if (!(await hasAdminPermission(ctx.from.id,'broadcasts.send'))) return next()
    if (ctx.chat.type !== 'private') return next()

    const draft = ctx.session.broadcastDraft
    if (!draft) {
      ctx.session.adminMode = undefined
      return next()
    }

    if (draft.messageIds.length >= 100) {
      ctx.session.adminMode = undefined
      await ctx.reply('В одном черновике можно отправить не больше 100 сообщений.')
      await showBroadcastDraftControls(ctx)
      return
    }

    const mediaGroupId = ctx.message.media_group_id
    if (draft.mediaGroupId && mediaGroupId !== draft.mediaGroupId) {
      await ctx.reply('Черновик уже содержит сообщение. Нажми «Предпросмотр» или «Заменить».')
      return
    }

    draft.sourceChatId = ctx.chat.id
    draft.mediaGroupId = mediaGroupId
    if (!draft.messageIds.includes(ctx.message.message_id)) {
      draft.messageIds.push(ctx.message.message_id)
      draft.messageIds.sort((a, b) => a - b)
    }

    if (!mediaGroupId) {
      await showBroadcastDraftControls(ctx)
      return
    }

    // Telegram присылает элементы альбома отдельными апдейтами. Ждём последний,
    // затем показываем одну панель управления для всей медиагруппы.
    const timerKey = `${ctx.chat.id}:${ctx.from.id}:${mediaGroupId}`
    const previousTimer = broadcastAlbumTimers.get(timerKey)
    if (previousTimer) clearTimeout(previousTimer)
    broadcastAlbumTimers.set(
      timerKey,
      setTimeout(async () => {
        broadcastAlbumTimers.delete(timerKey)
        try {
          await showBroadcastDraftControls(ctx)
        } catch (error) {
          console.error('Failed to finalize broadcast album draft:', error)
        }
      }, 1200)
    )
  })

  // ====================== СООБЩЕНИЯ ======================
  bot.on('message:text', async (ctx) => {
    const userId = ctx.from?.id
    if (!userId) return

    if (await handleAdminPanelText(ctx)) return
    if (await handleYandex360Text(ctx)) return
    if (await handleDeviceNameText(ctx)) return
    if (await handlePropWaitlistDeviceCountText(ctx)) return
    if (await handleCustomPaymentRejectText(ctx)) return
    if (channel === 'web') return
    if (await relayActiveConversationMessage(ctx)) return

    // В топике поддержки ввод из админ-панели (дата, имя, статус и т.д.)
    // должен обрабатываться раньше, чем обычный ответ пользователю.
    if (await relayAdminMessage(ctx)) return

    // Поля профиля и личные сценарии нельзя заполнять сообщениями из групп.
    if (ctx.chat.type !== 'private') return

    const profile = await getOrCreateUser(userId)

    if (ctx.session.editingField) {
      await handleEditingFieldText(ctx, userId)
      return
    }

    if (profile.reg === 'in_progress') {
      await handleRegistrationText(ctx, userId, ctx.message.text)
      return
    }

    if (ctx.session.teamInput) {
      await handleTeamInput(ctx, ctx.message.text)
      return
    }
    if (profile.inputMode === INPUT_MODES.CREATE_TEAM) {
      await handleCreateTeamText(ctx, userId)
      return
    }

    if (ctx.session.inSupportMode) {
      try {
        await sendUserMessageToSupport(ctx, userId)
        await markSupportUiOpened(ctx)
        try {
          await ctx.react('👍')
        } catch {}
      } catch (err) {
        console.error('Ошибка отправки в поддержку:', err)
        try {
          await ctx.react('👎')
        } catch {}
        await ctx.reply('⚠️ Не получилось отправить сообщение. Попробуйте ещё раз чуть позже.')
      }
      return
    }
  })

  // ========== ЧЕК (фото / документ) — ВЫСОКИЙ ПРИОРИТЕТ===========
  bot.on(['message:photo', 'message:document'], async (ctx) => {
    console.log(
      '📸 PHOTO/DOCUMENT HANDLER FIRED, waitingForReceipt =',
      ctx.session.waitingForReceipt
    )

    if (ctx.session.waitingForReceipt) {
      await handleReceiptUpload(ctx)
      return
    }

    if (await relayActiveConversationMessage(ctx)) return

    if (await relayAdminMessage(ctx)) return

    // Если не чек — проверяем поддержку
    if (ctx.session.inSupportMode) {
      try {
        await sendUserMessageToSupport(ctx, ctx.from.id)
        await markSupportUiOpened(ctx)
        try {
          await ctx.react('👍')
        } catch {}
      } catch (err) {
        console.error('Ошибка отправки медиа:', err)
        try {
          await ctx.react('👎')
        } catch {}
        await ctx.reply('⚠️ Не получилось отправить файл. Попробуйте ещё раз чуть позже.')
      }
      return
    }
  })
  bot.on('message:users_shared', async (ctx) => {
    if (!ctx.session.waitingForVolunteer) return

    ctx.session.waitingForVolunteer = false

    const shared = ctx.message.users_shared
    if (!shared || !shared.users || shared.users.length === 0) {
      await ctx.reply('❌ Не удалось получить пользователя')
      return
    }

    const volunteerTelegramId = shared.users[0].user_id

    // Дальше твоя логика
    const volunteer = await UserModel.findOne({ telegramId: volunteerTelegramId })

    if (volunteer?.reg !== 'done') {
      await ctx.reply('❌ Участник ещё не прошёл регистрацию в боте')
      return
    }

    // Проверка canAddVolunteer и т.д.
    const { canAddVolunteer } = await import('./services/volunteer.service.js')
    const check = await canAddVolunteer(ctx.from.id, volunteerTelegramId)

    if (!check.ok) {
      await ctx.reply(`❌ ${check.reason || 'Нельзя добавить этого участника'}`)
      return
    }

    // 💾 сохраняем в сессию
    ctx.session.payment = {
      product: 'volunteer',
      method: null,
      volunteerId: volunteerTelegramId,
    }

    await ctx.reply(`✅ Участник выбран: ${volunteer.fio || 'Без имени'}\n\nПереходим к оплате...`)

    // 👉 переход в оплату
    goTo(ctx.from.id, 'payment')
    await renderScreen(ctx, ctx.from.id, 'payment', undefined, { forceNew: true })
  })

  // Остальные типы сообщений поддержки: видео, голосовые, кружки, стикеры и т.д.
  bot.on('message', async (ctx) => {
    if (await relayActiveConversationMessage(ctx)) return
    if (await relayAdminMessage(ctx)) return
    if (ctx.chat.type !== 'private' || !ctx.from || !ctx.session.inSupportMode) return

    try {
      await sendUserMessageToSupport(ctx, ctx.from.id)
      await markSupportUiOpened(ctx)
      try {
        await ctx.react('👍')
      } catch {}
    } catch (error) {
      console.error('Ошибка отправки сообщения поддержки:', error)
      try {
        await ctx.react('👎')
      } catch {}
      await ctx.reply('⚠️ Этот тип сообщения не удалось отправить. Попробуйте текст или файл.')
    }
  })
  if (channel === 'web') return
  let checkingSubscriptions = false
  const checkSubscriptions = async () => {
    if (checkingSubscriptions) return
    checkingSubscriptions = true
    try {
      console.log('⏰ Проверка подписок и напоминаний...')
      await runReminders(bot).catch((error) => console.error('Ошибка проверки подписок:', error))
      await runYandex360Reminders(bot).catch((error) => console.error('Ошибка напоминаний Яндекс 360:', error))
      await runRenewalAdminPrompts(bot.api).catch((error) => console.error('Ошибка приглашений к продлению ProPresenter:', error))
      await runRenewalParticipantReminders(bot.api).catch((error) => console.error('Ошибка напоминаний ProPresenter:', error))
    } finally {
      checkingSubscriptions = false
    }
  }
  if (process.env.DISABLE_BACKGROUND_JOBS !== 'true') {
    void checkSubscriptions()
    setInterval(checkSubscriptions, 1000 * 60 * 10) // каждые 10 минут
  }
  const checkInactiveSupport = async () => {
    await autoCloseInactiveSupportTickets(bot.api).catch((error) =>
      console.error('Ошибка auto-close поддержки:', error)
    )
  }
  if (process.env.DISABLE_BACKGROUND_JOBS !== 'true') {
    const remind = () => remindWaitingSupport(bot.api).catch(() => console.error('Ошибка напоминания поддержки'))
    void remind()
    setInterval(remind, 60_000)
    void checkInactiveSupport()
    setInterval(checkInactiveSupport, 1000 * 60 * 10)
  }
}
