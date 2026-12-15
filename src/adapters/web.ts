import { Api, Bot, Context } from 'grammy'
import type { UserFromGetMe, Update } from 'grammy/types'
import { registerHandlers, type MyContext } from '../bot.js'
import type { FlowInput, Workflow } from '../api/workflows.js'
import type { TelegramWebAppUser } from '../api/auth/telegramWebAppAuth.js'
import { goTo, webNavigation } from '../state/ui.js'
import { telegramDeliveryFallback } from '../utils/telegramDeliveryFallback.js'
import { TOTAL_PAGES } from '../screens/payment-detail.js'
import { packCb, parseCb } from '../core/callback.js'
import type { Review } from '../api/review.js'
import { ADMIN_GROUP_ID } from '../config/env.js'
import { handleDeviceCallback } from '../handlers/proPresenterDevice.handlers.js'
import { handlePropVerifyAccept, handlePropVerifyReject } from '../handlers/propresenter.handlers.js'
import { callbackPermission } from '../handlers/adminPanel.handlers.js'
import { yandexPermission } from '../handlers/yandex360.handlers.js'
import { parseAdminPanelCallback } from '../constants/admin-panel.js'
import { WebError } from '../api/client.js'

let runtime: Bot<MyContext> | undefined
function handlers(api: Api) {
  if (!runtime) {
    runtime = new Bot<MyContext>(api.token)
    registerHandlers(runtime, 'web')
  }
  return runtime.middleware()
}

// Only render responses to this private chat. Other destinations (support,
// audit, payment review, notifications) continue through the Telegram API.
export async function runStep(api: Api, user: TelegramWebAppUser, flow: Workflow, input: FlowInput) {
  const uid = user.id
  const chat = { type: 'private' as const, id: uid, first_name: user.first_name }
  const from = { ...user, is_bot: false }
  const me = {
    id: Number(api.token.split(':')[0]),
    is_bot: true,
    first_name: 'ХАБ',
    username: process.env.BOT_USERNAME || 'hubbbhelp_bot',
  } as UserFromGetMe
  const base = { message_id: 1, chat, date: Math.floor(Date.now() / 1000) }
  const update: Update = input.callback
    ? {
        update_id: 0,
        callback_query: {
          id: flow.token || 'web',
          from,
          chat_instance: 'web',
          data: input.callback,
          message: { ...base, from: me, text: flow.step.text },
        },
      }
    : {
        update_id: 0,
        message: {
          ...base,
          ...input.message,
          from,
          chat,
          ...(input.text ? { text: input.text } : {}),
        } as Update['message'],
      }
  const local = new Api(api.token, api.options)
  const step: Workflow['step'] = { text: '', buttons: [] }
  const notices: string[] = []
  local.config.use(telegramDeliveryFallback)
  local.config.use(async (prev, method, payload, signal) => {
    const p = payload as Record<string, any>
    if (method === 'answerCallbackQuery') {
      if (p.text) notices.push(p.text)
      return { ok: true, result: true } as Awaited<ReturnType<typeof prev>>
    }
    if (Number(p.chat_id) !== uid || !/^(send|editMessage|deleteMessage|setMessageReaction)/.test(method))
      return prev(method, payload, signal)
    const message = p.media || p
    const text = message.text || message.caption
    if (text) {
      if (step.text && !step.buttons.length) notices.push(step.text)
      step.text = text
      step.spoilers = (message.caption_entities || message.entities || []).filter(
        (e: { type: string }) => e.type === 'spoiler',
      )
    }
    const media = message.media || message.video || message.photo
    if (typeof media === 'string' && !media.startsWith('.') && !media.includes('://'))
      step.media = { id: media, type: message.type || (message.video ? 'video' : 'photo') }
    if (p.reply_markup?.inline_keyboard) {
      step.buttons = p.reply_markup.inline_keyboard
        .flat()
        .map((button: { callback_data?: string; text: string }) => {
          const parsed = button.callback_data ? parseCb(button.callback_data) : null
          const routes: Record<string, string> = {
            contentScreens: '/catalog',
            add_subscription: '/catalog',
            support: '/support',
            team_list: '/teams',
            main: '/',
            profile: '/profile',
          }
          if (parsed?.s === 'propresenter' && !parsed.p)
            return { text: button.text, url: '/catalog/propresenter' }
          if (parsed?.s && Object.hasOwn(routes, parsed.s))
            return { text: button.text, url: routes[parsed.s] }
          return button
        })
        .filter((button: { callback_data?: string; url?: string }) => {
          if (button.url) return /^\/[a-z/]*$/.test(button.url) || /^(https?:\/\/|tg:\/\/)/i.test(button.url)
          if (!button.callback_data || button.callback_data === 'admin:root') return false
          const parsed = parseCb(button.callback_data)
          return (
            parsed?.a !== 'home' &&
            parsed?.a !== 'noop' &&
            !(parsed?.a === 'back' && flow.ui.stack.length <= 1)
          )
        })
    }
    return { ok: true, result: { ...base, from: me, text } } as Awaited<ReturnType<typeof prev>>
  })
  const ctx = Object.assign(new Context(update, local, me), { session: flow.session }) as MyContext
  const dispatch = handlers(api)
  await webNavigation.run(flow.ui, async () => {
    const nav = input.callback && parseCb(input.callback)
    if (nav && flow.ui.order) {
      // A receipt replaces the message in Telegram. In the web dialog it has its own Back step.
      if (nav.a === 'paid') goTo(uid, 'paid')
      if (
        nav.a === 'open' &&
        nav.s &&
        ['payment', 'rub_methods', 'rub_card_methods', 'crypto_method'].includes(nav.s)
      ) {
        const index = flow.ui.stack.map((item) => item.screen).lastIndexOf(nav.s)
        if (index >= 0) {
          flow.ui.stack.length = index
          flow.ui.current = nav.s
        }
      }
    }
    await dispatch(ctx, async () => {})
  })
  if (!step.text && !step.buttons.length && notices.length) {
    step.text = flow.step.text
    step.buttons = flow.step.buttons
    step.spoilers = flow.step.spoilers
  }
  if (flow.ui.current === 'payment_details') {
    const page = Number(flow.ui.currentParams?.page || 1)
    step.pagination = { page, total: TOTAL_PAGES }
    if (
      page === 1 &&
      flow.ui.stack.at(-1)?.screen === 'about_payment' &&
      !step.buttons.some((b) => b.callback_data === packCb({ a: 'back' }))
    ) {
      step.buttons.unshift({ text: 'Назад', callback_data: packCb({ a: 'back' }) })
    }
    for (const button of step.buttons) {
      const target = button.callback_data && parseCb(button.callback_data)
      if (target && target.s === 'payment_details' && typeof target.p === 'object')
        button.text = target.p.page > page ? 'Следующая страница' : 'Назад'
    }
    step.text = step.text.replace(/^ПОДРОБНОСТИ ОБ ОПЛАТЕ\s+\d+\/\d+\s+/, '').trim()
  }
  const prefix = notices.filter((n) => !step.text.includes(n)).join('\n')
  if (prefix) {
    step.notice = prefix
    step.text = prefix + '\n\n' + step.text
    step.spoilers = step.spoilers?.map((e) => ({ ...e, offset: e.offset + prefix.length + 2 }))
  }
  for (const button of step.buttons) {
    const data = button.callback_data
    if (data?.startsWith('ap:')) {
      const [scope, ...rest] = parseAdminPanelCallback(data)
      button.permission = callbackPermission(scope, rest)
    } else if (data?.startsWith('y360:')) {
      const action = data.split(':')[1]
      button.permission = yandexPermission(action)
      if (action === 'decide') button.additionalPermission = 'requests.edit'
    }
  }
  return step
}

// Use the stored forum message and its server-side request, never browser-supplied chat data.
export async function decide(api: Api, uid: number, request: Review) {
  const local = new Api(api.token, api.options)
  let notice = ''
  local.config.use(async (prev, method, payload, signal) => {
    if (method !== 'answerCallbackQuery') return prev(method, payload, signal)
    notice = String(('text' in payload && payload.text) || '')
    return { ok: true, result: true } as Awaited<ReturnType<typeof prev>>
  })
  const from = { id: uid, is_bot: false, first_name: 'ХАБ' }
  const caption = 'Поток №' + request.flowNumber + ' · ID: ' + request.owner + '\nКоманда: ' + request.teamId
  const update: Update = {
    update_id: 0,
    callback_query: {
      id: 'web',
      chat_instance: 'web',
      from,
      data: 'review',
      message: {
        message_id: request.messageId,
        chat: { type: 'supergroup', id: ADMIN_GROUP_ID, title: 'ХАБ' },
        text: caption,
        date: Math.floor(Date.now() / 1000),
      },
    },
  }
  const ctx = Object.assign(
    new Context(update, local, {
      id: Number(api.token.split(':')[0]),
      is_bot: true,
      first_name: 'ХАБ',
    } as UserFromGetMe),
    { session: { payment: null, isExtension: false } },
  ) as MyContext
  if (request.kind === 'device')
    await handleDeviceCallback(ctx, 'dv:' + (request.accept ? 'approve' : 'reject') + ':' + request.id)
  else
    await (request.accept ? handlePropVerifyAccept : handlePropVerifyReject)(
      ctx,
      request.teamId + ':' + request.flowNumber,
      caption,
      request.messageId,
    )
  if (notice && !['Подтверждено ✓', 'Отклонено ✗'].includes(notice)) throw new WebError(notice, 409)
}
