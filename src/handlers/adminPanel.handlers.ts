import { readCampus } from '../services/campusStore.js'
// handlers/adminPanel.handlers.ts
// Экраны и обработка callback/текста для админ-панели.
// Подключение — см. WIRING.md (несколько вставок в bot.ts).

import { confirmTeamDeletion } from './teamDeletion.js'
import { webNavigation } from '../state/ui.js'
import { completeRegistration, missingRegistrationFields } from '../services/registration.service.js'
import { UserModel } from '../models/User.js'
import { InlineKeyboard, type Context } from 'grammy'
import { handleTutorialAdminCallback } from './tutorialAdmin.handlers.js'
import { FormattedString } from '@grammyjs/parse-mode'
import { isAdmin } from '../config/admin.js'
import {
  describeRole, sectionLabels, optionalSections, disableAdminAccess, isAdmin as hasAdminAccess,
  canManageTarget, getAdminAccess, hasAdminPermission, isSuperAdmin, listAdminAccess, requireAdminPermission,
  restoreAdminAccess, setAdminPermission, upsertAdminAccess,
} from '../services/adminAccess.service.js'
import {
  ADMIN_ROLE_META,
  getAdminRoleDisplay, type AdminPermissionKey, type AdminRole,
} from '../constants/admin-access.js'
import { getProduct } from '../config/products.js'
import { isCampusAddon, isDollarPrice, refreshProductPrices, campusPrices, campusLabels, streamPrices, streamPriceLabels, parseStreamPrice, setDefaultStreamPrice, type StreamPriceField, formatPricePair, setProductPrice, validatePriceRub } from '../services/productPrice.service.js'
import {
  apCb,
  parseAdminPanelCallback,
  isAdminPanelCallback,
  statusDot,
  statusText,
  statusCustomEmojiId,
  formatDate,
  getDaysLeft,
  TEAM_PRODUCT_IDS,
  PRODUCT_EMOJI,
  PRODUCT_CUSTOM_EMOJI_IDS,
  PAGE_SIZE,
  ADMIN_MANAGEMENT_ICONS,
} from '../constants/admin-panel.js'
import * as ap from '../services/adminPanel.service.js'
import { getActiveRenewalForFlow, getRenewalCampaign, reconcileRenewalDevices, renewalListGroups, renewalListsText, renewalStats, renewalDecisionsFinal, setRenewalTargetDate, changeCompletedRenewalDate, completeRenewal, reopenRenewal, syncRenewalSummary } from '../services/proPresenterRenewal.service.js'
import { ProPresenterRenewalCampaignModel, ProPresenterRenewalSeatModel } from '../models/ProPresenterRenewal.js'
import { listFlowDevices, listTeamDevices, DEVICE_ICON } from '../services/proPresenterDevice.service.js'
import { SUPPORT_GROUP_ID } from '../config/env.js'
import { LOG_GROUP_ID } from '../config/logs.js'
import {
  getPendingBatch,
  getPendingBatches,
  countRequestedDevices,
  PROPRESENTER_BATCH_SIZE,
  requestBatchCapacity,
  cancelPendingBatchEntry,
} from '../services/proPresenterWaitlist.service.js'
import {
  createTeamForUser,
  generateTeamNameForUser,
  TeamNameValidationError,
  TeamOwnerNotFoundError,
  validateTeamName,
} from '../services/team.service.js'

const AUDIT_LOG_THREAD_ID = Number(process.env.AUDIT_LOG_THREAD_ID || 390)

// ---------- session helpers ----------

type ApInputMode =
  | 'search_user'
  | 'search_team'
  | 'edit_product_price'
  | 'edit_user_field'
  | 'add_user_to_team'
  | 'create_team_name'
  | 'edit_team_name'
  | 'set_team_sub_date'
  | 'assign_team_stream'
  | 'add_team_member'
  | 'transfer_ownership'
  | 'stream_field'
  | 'stream_date'
  | 'renewal_date'
  | 'stream_new'
  | 'waitlist_stream_new'
  | 'add_team_to_stream'
  | 'request_batch_title'
  | 'admin_access_id'

type ApInput = {
  mode: ApInputMode
  telegramId?: number
  teamId?: string
  product?: string
  field?: string
  flowNumber?: number
  campaignId?: string
  finishRenewal?: boolean
  step?: string
  draft?: Record<string, any>
  sourceChatId?: number
  sourceMessageId?: number
}

type MessageTarget = {
  chatId: number
  messageId: number
}

type RenderOptions = {
  targetMessage?: MessageTarget
  replaceOnFailure?: boolean
  forceNew?: boolean
  parseMode?: 'Markdown' | 'MarkdownV2'
}

function getSession(ctx: Context): any {
  return (ctx as any).session
}

function isSupportTopic(ctx: Context): boolean {
  return ctx.chat?.id === SUPPORT_GROUP_ID && Boolean(ctx.message?.message_thread_id)
}

/** В поддержке не создаём отдельное сообщение «готово»: ставим реакцию и
 * удаляем служебный ввод администратора. В личной админке результат показывает карточка. */
async function confirmAdminInput(ctx: Context, text: string) {
  if (!isSupportTopic(ctx)) {
    if ((ctx as any).adminInputTarget) return
    await ctx.reply(text)
    return
  }
  await ctx.react('👍').catch(() => {})
  await ctx.deleteMessage().catch(() => {})
}

async function guard(ctx: Context): Promise<boolean> {
  if (!ctx.from || !(await hasAdminAccess(ctx.from.id))) {
    await ctx.answerCallbackQuery?.({ text: 'Нет доступа' }).catch(() => {})
    return false
  }
  return true
}

function productName(id: string): string {
  return isCampusAddon(id) ? campusLabels[id] : getProduct(id)?.name || id
}

function escapeMd(text: string): string {
  return String(text ?? '').replace(/[_*[\]()~`>#+\-=|{}.!]/g, '\\$&')
}

function cleanProfileValue(value: unknown, fallback = '—'): string {
  const text = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
  return text || fallback
}

function getCallbackMessageTarget(ctx: Context): MessageTarget | undefined {
  const message = ctx.callbackQuery?.message
  if (!message || !('chat' in message)) return undefined
  return { chatId: message.chat.id, messageId: message.message_id }
}

/** Старые audit-сообщения уже содержат ap:* callbacks. Отличаем их от карточек,
 * чтобы обновление роутера сохранило и ранее отправленную историю. */
function isAuditShortcutMessage(ctx: Context): boolean {
  const message = ctx.callbackQuery?.message
  if (message && 'chat' in message && message.chat.id === LOG_GROUP_ID &&
      'text' in message && message.text?.includes('Кто выполнил')) return true
  if (
    !message ||
    !('chat' in message) ||
    message.chat.id !== SUPPORT_GROUP_ID ||
    message.message_thread_id !== AUDIT_LOG_THREAD_ID
  ) {
    return false
  }

  const buttons = message.reply_markup?.inline_keyboard.flat() || []
  return (
    buttons.length > 0 &&
    buttons.length <= 2 &&
    buttons.every(
      (button) =>
        'callback_data' in button &&
        (button.callback_data.startsWith('ap:u:') || button.callback_data.startsWith('ap:t:'))
    )
  )
}

function isMessageNotModified(error: unknown): boolean {
  const details = String((error as any)?.description || (error as any)?.message || '')
  return details.includes('message is not modified')
}

/** Рендерит экран: если есть callbackQuery — редактирует сообщение, иначе шлёт новое. */
async function render(
  ctx: Context,
  content: string | FormattedString,
  kb: InlineKeyboard,
  markdown = true,
  options: RenderOptions = {}
): Promise<MessageTarget | undefined> {
  const opts: any = { reply_markup: kb }
  const text = typeof content === 'string' ? content : content.text

  if (typeof content === 'string') {
    if (markdown) opts.parse_mode = options.parseMode || 'Markdown'
  } else {
    opts.entities = content.entities
  }

  const editTarget = options.forceNew
    ? undefined
    : options.targetMessage || (ctx as any).adminInputTarget || getCallbackMessageTarget(ctx)

  if (!options.forceNew && editTarget) {
    try {
      if (options.targetMessage || (ctx as any).adminInputTarget) {
        await ctx.api.editMessageText(
          editTarget.chatId,
          editTarget.messageId,
          text,
          opts
        )
      } else {
        await ctx.editMessageText(text, opts)
      }
      rememberInputTarget(ctx, editTarget)
      return editTarget
    } catch (error) {
      if (isMessageNotModified(error)) {
        rememberInputTarget(ctx, editTarget)
        return editTarget
      }

      if (options.replaceOnFailure && editTarget) {
        await ctx.api.deleteMessage(editTarget.chatId, editTarget.messageId).catch(() => {})
      }
    }
  }

  const sent = await ctx.reply(text, opts)
  const target = { chatId: sent.chat.id, messageId: sent.message_id }
  rememberInputTarget(ctx, target)
  return target
}

function rememberInputTarget(ctx: Context, target?: MessageTarget) {
  const input = getSession(ctx)?.adminPanelInput
  if (input && target) {
    input.sourceChatId = target.chatId
    input.sourceMessageId = target.messageId
  }
}

/** Keep private admin input in the existing panel, including validation and wizard steps. */
function adminInputContext(ctx: Context, input: ApInput): Context {
  if (input.sourceChatId !== ctx.chat?.id || !input.sourceMessageId) return ctx
  let target = { chatId: input.sourceChatId, messageId: input.sourceMessageId }
  return new Proxy(ctx, {
    get(original, key) {
      if (key === 'adminInputTarget') return target
      if (key === 'reply') return async (text: string, options: any = {}) => {
        try {
          const edited = await original.api.editMessageText(target.chatId, target.messageId, text, {
            ...options,
            reply_markup: options.reply_markup || new InlineKeyboard().text('‹ Меню', apCb('menu')),
          })
          rememberInputTarget(original, target)
          return edited
        } catch (error) {
          if (isMessageNotModified(error)) return { chat: original.chat, message_id: target.messageId }
          const sent = await original.reply(text, options)
          target = { chatId: sent.chat.id, messageId: sent.message_id }
          rememberInputTarget(original, target)
          return sent
        }
      }
      const value = Reflect.get(original, key, original)
      return typeof value === 'function' ? value.bind(original) : value
    },
  })
}

function paginationRow(kb: InlineKeyboard, page: number, totalPages: number, base: string) {
  if (totalPages <= 1) return
  const row: [string, string][] = []
  if (page > 0) row.push(['‹ Пред.', apCb(base, page - 1)])
  row.push([`${page + 1}/${totalPages}`, apCb(base, page)]) // неактивная, просто индикатор
  if (page < totalPages - 1) row.push(['След. ›', apCb(base, page + 1)])
  for (const [label, cb] of row) kb.text(label, cb)
  kb.row()
}

export function callbackPermission(scope: string, rest: string[]) {
  if (scope === 'tuts') return !rest[0] || ['topic', 'lesson'].includes(rest[0]) ? 'tutorials.view' as const : 'tutorials.edit' as const
  if (scope === 'subs') return 'subscriptions.view' as const
  if (scope === 'sub') return ['edit', 'price', 'save'].includes(rest[1]) ? 'subscriptions.edit' as const : 'subscriptions.view' as const
  if (scope === 'subteams') return 'subscriptions.view' as const
  if (scope === 'subteam') return 'teams.view' as const
  if (scope === 'ul' || scope === 'search_u') return 'users.view' as const
  if (scope === 'u') return rest[1] ? 'users.edit' as const : 'users.view' as const
  if (scope === 'tl' || scope === 'search_t') return 'teams.view' as const
  if (scope === 't') return rest[1] ? 'teams.edit' as const : 'teams.view' as const
  if (scope === 'streams') return 'streams.view' as const
  if (scope === 'streams_home') return 'streams.view' as const
  if (scope === 'collections') return 'streams.view' as const
  if (scope === 'collection') return rest[1] && rest[1] !== 'teams' ? 'streams.edit' as const : 'streams.view' as const
  if (scope === 'ct') return 'teams.view' as const
  if (scope === 'stream_prices' || (scope === 'stream' && rest[1] === 'edit' &&
    (rest[2] === 'connectionUsd' || rest[2] === 'renewalUsd'))) return 'subscriptions.edit' as const
  if (scope === 'stream_new') return 'streams.edit' as const
  if (scope === 'stream' && ['teams', 'addteam', 'addteam_pick'].includes(rest[1])) return 'streams.assign' as const
  if (scope === 'stream') return rest[1] ? 'streams.edit' as const : 'streams.view' as const
  if (scope === 'wait') {
    if (['create', 'publish', 'field'].includes(rest[1])) return 'streams.edit' as const
    return ['edit', 'rename', 'remove', 'remove_confirm'].includes(rest[1]) ? 'requests.edit' as const : 'requests.view' as const
  }
  if (scope === 'wt') return 'requests.view' as const
  if (scope === 'admins') return rest[0] === 'add' ? 'admins.manage' as const : 'admins.view' as const
  if (scope === 'admin') return !rest[1] || ['rights', 'pc'].includes(rest[1]) ? 'admins.view' as const : 'admins.manage' as const
  return undefined
}

function inputPermission(mode: ApInputMode) {
  if (mode === 'edit_product_price') return 'subscriptions.edit' as const
  if (mode === 'search_user') return 'users.view' as const
  if (['edit_user_field', 'add_user_to_team', 'create_team_name'].includes(mode)) return 'users.edit' as const
  if (mode === 'search_team') return 'teams.view' as const
  if (['edit_team_name', 'set_team_sub_date', 'assign_team_stream', 'add_team_member', 'transfer_ownership'].includes(mode)) return 'teams.edit' as const
  if (mode === 'add_team_to_stream') return 'streams.assign' as const
  if (['stream_field', 'stream_date', 'renewal_date', 'stream_new', 'waitlist_stream_new'].includes(mode)) return 'streams.edit' as const
  if (mode === 'request_batch_title') return 'requests.edit' as const
  if (mode === 'admin_access_id') return 'admins.manage' as const
  return undefined
}

// ==================== ГЛАВНОЕ МЕНЮ ====================

export async function showAdminPanelMenu(ctx: Context) {
  const access = ctx.from && await getAdminAccess(ctx.from.id)
  if (!access) return
  const kb = new InlineKeyboard()
  const can = (key: AdminPermissionKey) => access.permissions.includes(key)
  if (can('users.view')) kb.text('Юзеры', apCb('ul', 0)).icon(ADMIN_MANAGEMENT_ICONS.users)
  if (can('teams.view')) kb.text('Команды', apCb('tl', 0)).icon(ADMIN_MANAGEMENT_ICONS.teams).row()
  if (can('streams.view')) kb.text('Потоки ProPresenter', apCb('streams_home')).icon(ADMIN_MANAGEMENT_ICONS.streams)
  if (can('requests.view')) {
    const [batch] = await getPendingBatches()
    const label = batch ? `${batch.title} (${batch.count}/${requestBatchCapacity(batch.count)})` : 'Заявки на поток'
    kb.text(label, apCb('wait')).icon(ADMIN_MANAGEMENT_ICONS.requests).row()
  }
  if (can('tutorials.view')) kb.text('Туториалы', apCb('tuts')).icon('5375309569905938163')
  if (can('subscriptions.view')) kb.text('📦 Подписки', apCb('subs')).row()
  if (can('yandex.manage')) kb.text('Потоки Яндекс 360', 'y360:admin').icon('5310051278464778081').row()
  if (can('admins.view')) kb.text('Администраторы', apCb('admins')).icon(ADMIN_MANAGEMENT_ICONS.admins).row()
  kb.text('‹ Назад', 'admin:root')

  await render(ctx, '🛠 *Панель управления*\n\nВыбери раздел.', kb)
}

function subscriptionProduct(id: string) {
  if (id === 'propresenter' || !(TEAM_PRODUCT_IDS as readonly string[]).includes(id)) throw new Error('Подписка не найдена')
  return getProduct(id)!
}

async function showSubscriptions(ctx: Context) {
  const kb = new InlineKeyboard()
  kb.text('ProPresenter Campus · Presenter', apCb('sub', 'propresenter')).row()
  if (!webNavigation.getStore()) await refreshProductPrices()
  for (const id of Object.keys(campusLabels)) kb.text(campusLabels[id] + ' · ' + campusPrices[id] / 100 + ' $', apCb('sub', id)).row()
  for (const id of TEAM_PRODUCT_IDS.filter((productId) => productId !== 'propresenter')) {
    const product = subscriptionProduct(id)
    kb.text(product.name, apCb('sub', id)).icon(PRODUCT_CUSTOM_EMOJI_IDS[id]).row()
  }
  kb.text('‹ Меню', apCb('menu'))
  await render(ctx, '📦 Подписки\n\nВыбери подписку.', kb, false)
}

async function showSubscription(ctx: Context, id: string) {
  if (isDollarPrice(id)) {
    if (!webNavigation.getStore()) await refreshProductPrices()
    const title = id === 'propresenter' ? 'Presenter · новые подключения' : campusLabels[id]
    const usd = id === 'propresenter' ? streamPrices().connectionUsd : campusPrices[id] / 100
    const callback = apCb('sub', id, 'price')
    const web = webNavigation.getStore()
    if (web) web.fields = {
      title, product: id, permission: 'subscriptions.edit',
      rows: [{ label: id === 'propresenter' ? 'За место в год, $' : 'За период, $', value: usd + ' $', draft: String(usd), callback }],
    }
    const kb = new InlineKeyboard().text('Изменить цену', callback).row().text('‹ Подписки', apCb('subs'))
    return render(ctx, title + '\n' + usd + (id === 'propresenter' ? ' $ за место в год. На продления цена не влияет.' : ' $ за период'), kb, false)
  }
  const product = subscriptionProduct(id)
  const kb = new InlineKeyboard()
  const web = webNavigation.getStore()
  if (product.cartable) kb.text('✏️ Редактировать', apCb('sub', id, web ? 'price' : 'edit')).row()
  kb.text('👥 Команды', apCb('subteams', id, 0)).row()
  kb.text('‹ Подписки', apCb('subs'))
  const price = product.priceRub === null ? 'отдельная цена потока' : formatPricePair(product.priceRub)
  if (web) web.fields = {
    title: product.name, product: id, permission: 'subscriptions.edit',
    rows: [{ label: 'Цена, ₽', value: price, draft: String(product.priceRub ?? ''), callback: apCb('sub', id, 'price') }],
  }
  await render(ctx, `${product.name}\n\nЦена: ${price}`, kb, false)
}

async function showSubscriptionEdit(ctx: Context, id: string) {
  if (isDollarPrice(id) || webNavigation.getStore()) return showSubscription(ctx, id)
  const product = subscriptionProduct(id)
  if (!product.cartable || product.priceRub === null) throw new Error('Редактирование этой подписки недоступно')
  const kb = new InlineKeyboard()
    .text('💰 Цена', apCb('sub', id, 'price')).row()
    .text('‹ К подписке', apCb('sub', id))
  await render(ctx, `✏️ ${product.name}\n\nЦена: ${formatPricePair(product.priceRub)}`, kb, false)
}

async function promptSubscriptionPrice(ctx: Context, id: string) {
  if (isDollarPrice(id)) {
    getSession(ctx).adminPanelInput = { mode: 'edit_product_price', product: id } as ApInput
    return render(ctx, productName(id) + ' · введи цену в долларах', new InlineKeyboard().text('‹ Назад', apCb('sub', id)), false)
  }
  const product = subscriptionProduct(id)
  if (!product.cartable) throw new Error('Цена этой подписки недоступна для редактирования')
  getSession(ctx).adminPanelInput = { mode: 'edit_product_price', product: id } as ApInput
  await render(ctx, 'Введите новую цену в рублях:', new InlineKeyboard().text('‹ Назад', apCb('sub', id, 'edit')), false)
}

async function showSubscriptionTeams(ctx: Context, id: string, page: number) {
  const product = subscriptionProduct(id)
  const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0
  const { teams, total, totalPages } = await ap.adminListActiveSubscriptionTeams(id, safePage)
  const kb = new InlineKeyboard()
  for (const team of teams) kb.text(team.name.slice(0, 60), apCb('subteam', id, safePage, team._id.toString())).row()
  paginationRow(kb, safePage, totalPages, `subteams:${id}`)
  kb.text('‹ К подписке', apCb('sub', id))
  await render(ctx, `${product.name} · активные команды: ${total}${teams.length ? '' : '\n\nКоманд пока нет.'}`, kb, false)
}

async function showAdmins(ctx: Context) {
  await requireAdminPermission(ctx.from!.id, 'admins.view')
  const admins = await listAdminAccess()
  const kb = new InlineKeyboard()
  for (const admin of admins) {
    const user = await ap.adminGetUser(admin.telegramId)
    const meta = getAdminRoleDisplay(admin.role)
    const identity = user?.username ? `@${user.username.replace(/^@/, '')}` : user?.fio || String(admin.telegramId)
    const state = admin.active ? '' : ' · отключён'
    kb.text(`${meta.fallbackEmoji} ${describeRole(admin.role, admin.telegramId).label} · ${identity}${state}`.slice(0, 60), apCb('admin', admin.telegramId)).row()
  }
  if (await hasAdminPermission(ctx.from!.id, 'admins.manage')) kb.text('➕ Добавить', apCb('admins', 'add')).row()
  kb.text('← Назад', apCb('menu'))
  await render(ctx, '👮 Администраторы', kb, false)
}

async function showAdminAccessCard(ctx: Context, telegramId: number) {
  await requireAdminPermission(ctx.from!.id, 'admins.view')
  const access = (await listAdminAccess()).find((item) => item.telegramId === telegramId)
  if (!access) throw new Error('Администратор не найден')
  const user = await ap.adminGetUser(telegramId)
  const meta = getAdminRoleDisplay(access.role)
  const canManage = await hasAdminPermission(ctx.from!.id, 'admins.manage')
  const editable = canManage && canManageTarget(ctx.from!.id, telegramId)
  const role = describeRole(access.role, telegramId, access.permissions)
  const status = !access.active ? 'Отключён' : access.bootstrap ? 'Системный доступ' : 'Активен'
  const web = webNavigation.getStore()
  if (web) web.fields = {
    title: user?.fio || user?.username || meta.title, personId: telegramId, permission: 'admins.manage',
    rows: [
      { label: 'Telegram ID', value: String(telegramId) },
      { label: 'Username', value: user?.username ? '@' + user.username.replace(/^@/, '') : '—' },
      { label: 'Роль', value: role.label, menu: editable && access.active, callback: editable && access.active ? apCb('admin', telegramId, 'roles') : undefined },
      { label: 'Статус', value: status },
      { label: 'Доступ', value: role.description },
      ...(role.extra.length ? [{ label: 'Дополнительно', value: role.extra.join(', ') }] : []),
    ],
  }
  const kb = new InlineKeyboard()
  if (editable && access.active && optionalSections[access.role]) kb.text('🔐 Права доступа', apCb('admin', telegramId, 'rights')).row()
  if (editable) {
    if (access.active) {
      kb.text('🔄 Изменить роль', apCb('admin', telegramId, 'roles')).row()
      kb.text('🚫 Отключить доступ', apCb('admin', telegramId, 'disable')).row()
    } else {
      kb.text('✅ Восстановить доступ', apCb('admin', telegramId, 'restore')).row()
    }
    kb.text('🗑️ Удалить из сотрудников', apCb('admin', telegramId, web ? 'remove' : 'confirmremove')).row()
  }
  kb.text('← Назад', apCb('admins'))
  let text = new FormattedString('').emoji(meta.fallbackEmoji, meta.customEmojiId).plain(` ${role.label.toUpperCase()}\n\n`)
  if (user?.fio) text = text.plain(`${user.fio}\n`)
  if (user?.username) text = text.plain(`@${user.username.replace(/^@/, '')}\n`)
  text = text.plain(`ID: ${telegramId}\n\nРоль: `).emoji(meta.fallbackEmoji, meta.customEmojiId).plain(` ${role.label}\nСтатус: ${status}\n\nДоступ:\n`)
  text = text.plain(role.description + (role.extra.length ? '\nДополнительно: ' + role.extra.join(', ') : ''))
  await render(ctx, text, kb, false)
}

async function promptAddAdmin(ctx: Context) {
  await requireAdminPermission(ctx.from!.id, 'admins.manage')
  const kb = new InlineKeyboard()
  for (const [key, meta] of Object.entries(ADMIN_ROLE_META))
    kb.text(meta.fallbackEmoji + ' ' + meta.label, apCb('admins', 'add', key)).row()
  kb.text('← Назад', apCb('admins'))
  const web = webNavigation.getStore()
  if (web) web.rolePicker = { change: false }
  await render(ctx, '👮 ДОБАВЛЕНИЕ АДМИНИСТРАТОРА\n\nВыберите роль:', kb, false)
}

async function promptAdminId(ctx: Context, role: AdminRole) {
  if (!ADMIN_ROLE_META[role]) throw new Error('Неизвестная роль администратора')
  if (role === 'superadmin' && !(await isSuperAdmin(ctx.from!.id))) throw new Error('Недостаточно прав для выполнения этого действия.')
  const meta = getAdminRoleDisplay(role)
  getSession(ctx).adminPanelInput = { mode: 'admin_access_id', draft: { role } } as ApInput
  const text = new FormattedString('').emoji(meta.fallbackEmoji, meta.customEmojiId).plain(` ${meta.addTitle}\n\nОтправьте Telegram ID пользователя.`)
  await render(ctx, text, new InlineKeyboard().text('← Назад', apCb('admins', 'add')), false)
}

async function showAddAdminConfirm(ctx: Context, telegramId: number, role: AdminRole) {
  if (role === 'superadmin' && !(await isSuperAdmin(ctx.from!.id))) throw new Error('Недостаточно прав для выполнения этого действия.')
  const user = await ap.adminGetUser(telegramId)
  const meta = getAdminRoleDisplay(role)
  let text = new FormattedString('').emoji(meta.fallbackEmoji, meta.customEmojiId).plain(` ${meta.confirmTitle}\n\n`)
  if (user?.fio) text = text.plain(`Имя: ${user.fio}\n`)
  if (user?.username) text = text.plain(`Username: @${user.username.replace(/^@/, '')}\n`)
  text = text.plain(`Telegram ID: ${telegramId}\n\nРоль: ${meta.fallbackEmoji} ${meta.label}`)
  if (role === 'superadmin') text = text.plain('\n\nСуперадмин получит доступ ко всем разделам CRM, кроме логов разработчика.\n\n⚠️ Это максимальный уровень доступа.')
  const kb = new InlineKeyboard().text('✅ Подтвердить', apCb('admin', telegramId, 'add', role)).row().text('❌ Отмена', apCb('admins'))
  await render(ctx, text, kb, false)
}

async function showAdminAdded(ctx: Context, telegramId: number, role: AdminRole) {
  const user = await ap.adminGetUser(telegramId)
  const meta = getAdminRoleDisplay(role)
  let text = new FormattedString('').plain(`✅ ${meta.label} добавлен\n\n`).emoji(meta.fallbackEmoji, meta.customEmojiId).plain(` ${user?.fio || (user?.username ? '@' + user.username.replace(/^@/, '') : telegramId)}`)
  text = text.plain('\n\nДоступ: ' + describeRole(role).description)
  const kb = new InlineKeyboard()
  if (optionalSections[role]) kb.text('🔐 Настроить права', apCb('admin', telegramId, 'rights')).row()
  kb.text('← К администраторам', apCb('admins'))
  await render(ctx, text, kb, false)
}

async function showAdminRolePicker(ctx: Context, telegramId: number) {
  const access = (await listAdminAccess()).find((item) => item.telegramId === telegramId)
  if (!access || !canManageTarget(ctx.from!.id, telegramId)) throw new Error('Роль системного суперадмина изменить нельзя')
  const kb = new InlineKeyboard()
  for (const [key, meta] of Object.entries(ADMIN_ROLE_META))
    kb.text(meta.fallbackEmoji + ' ' + meta.label, apCb('admin', telegramId, 'setrole', key)).row()
  kb.text('← Назад', apCb('admin', telegramId))
  const meta = getAdminRoleDisplay(access.role)
  const web = webNavigation.getStore()
  if (web) web.rolePicker = { change: true, current: access.active ? meta.label : undefined }
  await render(ctx, `🔄 ИЗМЕНЕНИЕ РОЛИ\n\nТекущая роль:\n${meta.fallbackEmoji} ${meta.label}\n\nВыберите новую:`, kb, false)
}

async function showAdminPermissions(ctx: Context, telegramId: number) {
  const access = (await listAdminAccess()).find(item => item.telegramId === telegramId)
  if (!access) throw new Error('Администратор не найден')
  const sections = optionalSections[access.role]
  if (!sections || !access.active) return showAdminAccessCard(ctx, telegramId)
  await requireAdminPermission(ctx.from!.id, 'admins.manage')
  const kb = new InlineKeyboard()
  const options = sections.map(key => {
    const callback = apCb('admin', telegramId, 'pt', key)
    const enabled = access.permissions.includes(key)
    const label = sectionLabels[key]!
    kb.text((enabled ? '✅ ' : '❌ ') + label, callback).row()
    return { label, enabled, callback }
  })
  const web = webNavigation.getStore()
  if (web) web.accessGroups = [{ label: 'Дополнительные разделы', options }]
  kb.text('← Назад', apCb('admin', telegramId))
  await render(ctx, getAdminRoleDisplay(access.role).label + ' · ' + telegramId, kb, false)
}

async function showWaitlistBatches(ctx: Context) {
  const batches = await getPendingBatches()
  const kb = new InlineKeyboard()
  for (const batch of batches) {
    kb.text(
      `${batch.title} · ${batch.count}/${requestBatchCapacity(batch.count)}`.slice(0, 60),
      apCb('wait', batch._id)
    ).row()
  }
  kb.text('‹ Меню', apCb('menu'))
  await render(ctx, batches.length ? '📋 Очереди ProPresenter:' : 'Заявок сейчас нет.', kb, false)
}

async function showWaitlistBatch(ctx: Context, flowNumber: number) {
  const entries = await getPendingBatch(flowNumber)
  const count = countRequestedDevices(entries)
  const capacity = requestBatchCapacity(count)
  const title = await ap.adminGetRequestBatchTitle(flowNumber)
  const canEdit = Boolean(ctx.from && await hasAdminPermission(ctx.from.id, 'requests.edit'))
  const kb = new InlineKeyboard()
  const ui = webNavigation.getStore()
  if (ui) ui.streamRows = {}
  let position = 0
  for (const entry of entries) {
    position += 1
    const team = await ap.adminGetTeam(entry.teamId)
    const label = team ? `👥 ${position}. ${team.name}` : `⚠️ ${position}. Команда не найдена`
    const callback = apCb('wt', entry.teamId, flowNumber)
    if (ui?.streamRows && team) ui.streamRows[callback] = { name: team.name, seats: entry.deviceCount || 1 }
    kb.text(label.slice(0, 60), callback).row()
  }

  if (count >= capacity) {
    kb.text(`✅ Поток №${flowNumber} создал`, apCb('wait', flowNumber, 'create')).row()
  }
  const web = webNavigation.getStore()
  if (web) {
    web.fields = { title: 'Заявки на поток', product: 'propresenter', permission: 'requests.edit', rows: [
      { label: 'Название', value: title, callback: apCb('wait', flowNumber, 'rename') },
      { label: 'Заполнено мест', value: count + '/' + capacity },
    ] }
    kb.text('Изменить название', apCb('wait', flowNumber, 'rename')).row()
      .text('Удалить команду из заявок', apCb('wait', flowNumber, 'remove')).row()
  } else if (canEdit) kb.text('Редактировать', apCb('wait', flowNumber, 'edit')).icon('5956143844457189176').row()
  kb.text('‹ К заявкам', apCb('wait'))
  const text =
    `📋 ${title}\n\n` +
    `Заполнено мест: ${count}/${capacity}\n` +
    (entries.length ? 'Нажми на команду, чтобы открыть её профиль.' : 'Заявок пока нет.')
  await render(ctx, text, kb, false)
}

async function showWaitlistEdit(ctx: Context, flowNumber: number) {
  await requireAdminPermission(ctx.from!.id, 'requests.edit')
  const kb = new InlineKeyboard()
    .text('Изменить название', apCb('wait', flowNumber, 'rename')).icon('5956143844457189176').row()
    .text('Удалить команду из заявок', apCb('wait', flowNumber, 'remove')).icon('5979070714890686650').row()
    .text('← Назад', apCb('wait', flowNumber))
  await render(ctx, '✏️ Редактирование заявок', kb, false)
}

async function showWaitlistRemove(ctx: Context, flowNumber: number, teamId?: string) {
  await requireAdminPermission(ctx.from!.id, 'requests.edit')
  const entries = await getPendingBatch(flowNumber)
  const kb = new InlineKeyboard()
  if (teamId) {
    const entry = entries.find(item => item.teamId === teamId)
    if (!entry) throw new Error('Заявка уже отсутствует')
    const team = await ap.adminGetTeam(teamId)
    kb.text('Да, удалить заявку', apCb('wait', flowNumber, 'remove_confirm', teamId)).icon('5979070714890686650').row()
    kb.text('← Назад', apCb('wait', flowNumber, 'remove'))
    await render(ctx, `Удалить команду «${team?.name || teamId}» из заявок на поток №${flowNumber}?`, kb, false)
    return
  }
  for (const entry of entries) {
    const team = await ap.adminGetTeam(entry.teamId)
    kb.text((team?.name || 'Команда не найдена').slice(0, 55), apCb('wait', flowNumber, 'remove', entry.teamId)).row()
  }
  kb.text('← Назад', apCb('wait', flowNumber, 'edit'))
  await render(ctx, entries.length ? 'Выберите команду, заявку которой нужно удалить:' : 'Заявок в этом потоке нет.', kb, false)
}

async function promptWaitlistTitle(ctx: Context, flowNumber: number) {
  await requireAdminPermission(ctx.from!.id, 'requests.edit')
  getSession(ctx).adminPanelInput = { mode: 'request_batch_title', flowNumber } as ApInput
  await render(ctx, 'Введите новое название:', new InlineKeyboard().text('← Назад', apCb('wait', flowNumber, 'edit')), false)
}

async function startWaitlistStream(ctx: Context, flowNumber: number) {
  const entries = await getPendingBatch(flowNumber)
  const count = countRequestedDevices(entries)
  const capacity = requestBatchCapacity(count)
  if (count < capacity) {
    throw new Error(`Поток ещё не собран: ${count}/${capacity}`)
  }
  getSession(ctx).adminPanelInput = {
    mode: 'waitlist_stream_new',
    step: 'email',
    flowNumber,
    draft: {},
  } as ApInput
  await render(
    ctx,
    `Создание потока №${flowNumber} для ${entries.length} команд (${countRequestedDevices(entries)} устройств).\n\nВведи логин (email):`,
    new InlineKeyboard().text('‹ Отмена', apCb('wait', flowNumber)),
    false
  )
}

async function showWaitlistStreamPreview(ctx: Context, flowNumber: number, draft: Record<string, any>) {
  const entries = await getPendingBatch(flowNumber)
  const count = countRequestedDevices(entries)
  const capacity = requestBatchCapacity(count)
  if (count !== capacity) throw new Error('Состав потока изменился. Откройте заявки заново.')
  getSession(ctx).adminPanelInput = { mode: 'waitlist_stream_new', step: 'preview', flowNumber, draft } as ApInput
  const kb = new InlineKeyboard()
    .text('Логин', apCb('wait', flowNumber, 'field', 'email'))
    .text('Пароль', apCb('wait', flowNumber, 'field', 'password')).row()
    .text('Чат', apCb('wait', flowNumber, 'field', 'chatLink'))
    .text('Дата', apCb('wait', flowNumber, 'field', 'expiresAt')).row()
    .text('✅ Опубликовать поток', apCb('wait', flowNumber, 'publish')).row()
    .text('‹ К заявкам', apCb('wait', flowNumber))
  await render(ctx, `Проверьте поток №${flowNumber}:\n\nУстройств: ${count}/${capacity}\nКоманд: ${entries.length}\nЛогин: ${draft.email}\nПароль: ${'•'.repeat(String(draft.password).length)}\nЧат: ${draft.chatLink || 'нет'}\nДата окончания: ${formatDate(draft.expiresAt)}`, kb, false)
}

async function publishWaitlistStream(ctx: Context, flowNumber: number, draft: Record<string, any>) {
  const { stream, entries } = await ap.adminCreateStreamFromWaitlist({
    flowNumber, email: draft.email, password: draft.password,
    chatLink: draft.chatLink, expiresAt: new Date(draft.expiresAt), adminTelegramId: ctx.from?.id,
  })
  getSession(ctx).adminPanelInput = undefined
  const recipients = [...new Set(await Promise.all(entries.map(async (entry: any) =>
    (await ap.adminGetTeam(entry.teamId))?.ownerId || entry.requestedBy as number
  )))]
  for (const telegramId of recipients) {
    await ctx.api.sendMessage(telegramId,
      `✅ Поток ProPresenter №${stream.flowNumber} создан!\n\n` +
      `📧 Логин: ${stream.email}\n🔑 Пароль: ${stream.password}\n` +
      (stream.chatLink ? `💬 Чат: ${stream.chatLink}\n` : '') +
      `📅 Доступ до: ${formatDate(stream.expiresAt)}\n\nДоступ уже появился в профиле команды.`
    ).catch((error) => console.error(`Не удалось уведомить ${telegramId}:`, error))
  }
  const communityGroupId = Number(process.env.HUB_COMMUNITY_GROUP_ID || 0)
  if (communityGroupId) {
    const notice = new FormattedString('')
      .emoji('🎬', '5251272469175631339')
      .bold(` ProPresenter · поток №${stream.flowNumber} открыт`)
      .plain(`\nМеста для устройств: ${countRequestedDevices(entries)}/${stream.capacity}\n`)
      .plain(`Доступ до ${formatDate(stream.expiresAt)}. Участники получили данные в боте.`)
    await ctx.api.sendMessage(communityGroupId, notice.text, {
      entities: notice.entities,
      message_thread_id: Number(process.env.HUB_COMMUNITY_PROPRESENTER_THREAD_ID || 2),
    }).catch((error) => console.error('Не удалось объявить поток в Hub Community:', error))
  }
  await ctx.reply(`✅ Поток №${stream.flowNumber} создан: ${countRequestedDevices(entries)} устройств, ${entries.length} команд.`)
  await showStreamCard(replyOnlyCtx(ctx), stream.flowNumber)
}

// ==================== ЮЗЕРЫ: список / поиск ====================

async function showUserList(ctx: Context, page: number, renderOptions: RenderOptions = {}): Promise<void> {
  const { users, total, totalPages } = await ap.adminListUsers(page)
  if (page > 0 && !users.length) return showUserList(ctx, Math.max(0, totalPages - 1))
  getSession(ctx).usersPage = page
  getSession(ctx).usersSearch = undefined

  const kb = new InlineKeyboard()

  for (const u of users) {
    const label = `${u.fio || 'без имени'} · ${u.telegramId}`
    kb.text(label.slice(0, 60), apCb('u', u.telegramId)).row()
  }

  paginationRow(kb, page, totalPages, 'ul')
  kb.text('🔍 Поиск', apCb('search_u')).row()
  kb.text('‹ Меню', apCb('menu'))

  const text = users.length
    ? `👥 Юзеры: ${total} всего (стр. ${page + 1}/${totalPages}, по ${PAGE_SIZE} на странице)`
    : 'Юзеров пока нет.'
  await render(ctx, text, kb, false, renderOptions)
}

async function promptSearchUsers(ctx: Context) {
  getSession(ctx).adminPanelInput = { mode: 'search_user' } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('ul', 0))
  await render(ctx, 'Введи telegram ID, @username или ФИО:', kb, false)
}

async function runUserSearch(ctx: Context, query: string) {
  getSession(ctx).usersSearch = query
  const users = await ap.adminSearchUsers(query)
  if (users.length === 0) {
    await render(ctx, 'Ничего не найдено.', new InlineKeyboard().text('К списку', apCb('ul', 0)), false)
    return
  }
  const kb = new InlineKeyboard()
  for (const u of users) {
    const label = `${u.fio || 'без имени'} · ${u.telegramId}`
    kb.text(label.slice(0, 60), apCb('u', u.telegramId)).row()
  }
  kb.text('‹ Меню', apCb('menu'))
  await render(ctx, `Найдено: ${users.length}`, kb, false)
}

// ==================== КАРТОЧКА ЮЗЕРА ====================

async function showUserCard(
  ctx: Context,
  telegramId: number,
  renderOptions: RenderOptions = {}
) {
  const user = await ap.adminGetUser(telegramId)
  if (!user) {
    await render(
      ctx,
      'Пользователь не найден',
      new InlineKeyboard().text('‹ Меню', apCb('menu')),
      false,
      renderOptions
    )
    return
  }

  const teams = await ap.adminGetTeamsForUser(telegramId)
  const web = webNavigation.getStore()
  if (web) web.card = {
    kind: 'user', person: { id: telegramId, name: user.fio || '', username: user.username },
    city: user.city, church: user.church, registered: user.reg === 'done', missing: missingRegistrationFields(user),
    teams: teams.map(t => ({ id: String(t._id), name: t.name, owner: t.ownerId === telegramId })),
  }
  const teamsText = teams.length
    ? teams.map((t) => `• ${escapeMd(t.name)}${t.ownerId === telegramId ? ' 👑' : ''}`).join('\n')
    : '—'

  const text =
    `👤 *${escapeMd(user.fio || 'без имени')}*\n` +
    `ID: \`${user.telegramId}\`\n` +
    `Username: ${user.username ? '@' + escapeMd(user.username) : '—'}\n` +
    `Город: ${escapeMd(user.city || '—')}\n` +
    `Церковь: ${escapeMd(user.church || '—')}\n` +
    `Регистрация: ${escapeMd(user.reg)}\n\n` +
    `*Команды:*\n${teamsText}`

  const kb = new InlineKeyboard()
    .text('✏️ ФИО', apCb('u', telegramId, 'edit', 'fio'))
    .text('✏️ Город', apCb('u', telegramId, 'edit', 'city'))
    .row()
    .text('✏️ Церковь', apCb('u', telegramId, 'edit', 'church'))
    .row()
    .url('👤 Открыть Telegram-профиль', `tg://user?id=${telegramId}`)
    .row()

  if (user.reg !== 'done' && !missingRegistrationFields(user).length)
    kb.text('Завершить регистрацию', apCb('u', telegramId, 'register')).row()

  for (const t of teams) {
    kb.text(`👥 ${t.name}`, apCb('t', t._id.toString())).row()
  }

  if (ctx.from && await hasAdminPermission(ctx.from.id, 'yandex.manage')) {
    kb.text('➕ Добавить Яндекс 360', `y360:user:${telegramId}`)
      .icon('5310051278464778081').row()
  }

  kb.text('➕ Создать команду', apCb('u', telegramId, 'ct')).row()
  kb.text('➕ Добавить в команду', apCb('u', telegramId, 'addteam')).row()
  if (teams.length) {
    kb.text('➖ Убрать из команды', apCb('u', telegramId, 'rmteam_menu')).row()
  }
  kb.text('🗑 Удалить юзера', apCb('u', telegramId, 'del')).row()
  kb.text('‹ К списку', apCb('ul', 0))

  await render(ctx, text, kb, true, { ...renderOptions, parseMode: 'MarkdownV2' })
}

/** Открывает карточку пользователя новым сообщением — используется из топика поддержки. */
export async function showAdminUserCard(ctx: Context, telegramId: number) {
  await showUserCard(ctx, telegramId, { forceNew: true })
}

async function showCreateTeamScreen(ctx: Context, telegramId: number) {
  const user = await ap.adminGetUser(telegramId)
  if (!user) {
    await showUserCard(ctx, telegramId, { replaceOnFailure: true })
    return
  }

  const fio = cleanProfileValue(user.fio)
  const city = cleanProfileValue(user.city)
  const church = cleanProfileValue(user.church)
  const creatorUi = webNavigation.getStore()
  if (creatorUi) creatorUi.teamCreator = { fio, city, church }
  const text =
    '👥 *СОЗДАНИЕ КОМАНДЫ*\n\n' +
    `Пользователь:\n${escapeMd(fio)}\n\n` +
    `Город: ${escapeMd(city)}\n` +
    `Церковь: ${escapeMd(church)}\n\n` +
    'Как создать название команды?'

  const kb = new InlineKeyboard()
    .text('✨ Сгенерировать', apCb('u', telegramId, 'ct', 'g'))
    .row()
    .text('✏️ Ввести вручную', apCb('u', telegramId, 'ct', 'm'))
    .row()
    .text('‹ Назад', apCb('u', telegramId))

  await render(ctx, text, kb, true, { replaceOnFailure: true })
}

async function promptCreateTeamName(ctx: Context, telegramId: number) {
  const user = await ap.adminGetUser(telegramId)
  if (!user) {
    await showUserCard(ctx, telegramId, { replaceOnFailure: true })
    return
  }

  const session = getSession(ctx)
  const currentTarget = getCallbackMessageTarget(ctx)
  const input: ApInput = {
    mode: 'create_team_name',
    telegramId,
    sourceChatId: currentTarget?.chatId,
    sourceMessageId: currentTarget?.messageId,
  }
  session.adminPanelInput = input

  const kb = new InlineKeyboard().text('‹ Отмена', apCb('u', telegramId))
  const target = await render(
    ctx,
    '✏️ *СОЗДАНИЕ КОМАНДЫ*\n\n' +
      `Пользователь: ${escapeMd(cleanProfileValue(user.fio))}\n\n` +
      'Отправьте название новой команды сообщением.',
    kb,
    true,
    { replaceOnFailure: true }
  )

  if (target) {
    input.sourceChatId = target.chatId
    input.sourceMessageId = target.messageId
    session.adminPanelInput = input
  }
}

async function createAdminTeam(ctx: Context, telegramId: number, name: unknown) {
  const user = await ap.adminGetUser(telegramId)
  if (!user) throw new TeamOwnerNotFoundError()

  const team = await createTeamForUser({
    userId: telegramId,
    name,
    createdByAdminId: ctx.from!.id,
  })
  const teamId = team?._id?.toString()
  if (!teamId) throw new Error('Created team has no identifier')
  return team
}

function logAdminTeamCreationError(ctx: Context, telegramId: number, error: unknown) {
  console.error('Admin team creation failed:', {
    adminTelegramId: ctx.from?.id,
    targetUserId: telegramId,
    error,
  })
}

async function showAdminActionError(ctx: Context, message: string) {
  if (ctx.callbackQuery) {
    await ctx.answerCallbackQuery({ text: message, show_alert: true }).catch(() => {})
    return
  }
  await ctx.reply(`❌ ${message}`)
}

async function createGeneratedTeam(ctx: Context, telegramId: number) {
  try {
    const user = await ap.adminGetUser(telegramId)
    if (!user) throw new TeamOwnerNotFoundError()

    const name = generateTeamNameForUser(user)
    await createAdminTeam(ctx, telegramId, name)
    await showUserCard(ctx, telegramId, { replaceOnFailure: true })
  } catch (error) {
    if (error instanceof TeamOwnerNotFoundError) {
      try {
        await showUserCard(ctx, telegramId, { replaceOnFailure: true })
      } catch (renderError) {
        logAdminTeamCreationError(ctx, telegramId, renderError)
        await showAdminActionError(ctx, 'Пользователь не найден.')
      }
      return
    }

    logAdminTeamCreationError(ctx, telegramId, error)
    const message =
      error instanceof TeamNameValidationError
        ? error.message
        : 'Не удалось создать команду. Попробуйте ещё раз.'
    await showAdminActionError(ctx, message)
  }
}

async function handleCreateTeamCallback(ctx: Context, telegramId: number, method?: string) {
  try {
    if (!method) await showCreateTeamScreen(ctx, telegramId)
    else if (method === 'g') await createGeneratedTeam(ctx, telegramId)
    else if (method === 'm') await promptCreateTeamName(ctx, telegramId)
  } catch (error) {
    logAdminTeamCreationError(ctx, telegramId, error)
    await showAdminActionError(ctx, 'Не удалось открыть создание команды. Попробуйте ещё раз.')
  }
}

async function showDeleteUserConfirm(ctx: Context, telegramId: number) {
  const user = await ap.adminGetUser(telegramId)
  if (!user) {
    await showUserCard(ctx, telegramId, { replaceOnFailure: true })
    return
  }

  const teams = await ap.adminGetTeamsForUser(telegramId)
  const ownedTeamsCount = teams.filter((team) => team.ownerId === telegramId).length
  const membershipsCount = teams.length - ownedTeamsCount
  const web = webNavigation.getStore()
  if (web) web.deleteUser = {
    id: telegramId, name: user.fio || user.username || 'Без имени',
    owned: ownedTeamsCount, memberships: membershipsCount,
  }
  const text =
    '🗑 *УДАЛЕНИЕ ПОЛЬЗОВАТЕЛЯ*\n\n' +
    `Пользователь: *${escapeMd(cleanProfileValue(user.fio, 'без имени'))}*\n` +
    `ID: \`${telegramId}\`\n\n` +
    'Будут удалены профиль пользователя, его обращения, связанные приглашения, запись участника Яндекс 360 и его заявки.\n' +
    `Собственные команды: ${ownedTeamsCount} — будут удалены вместе с подписками без возврата средств.\n` +
    `Участие в чужих командах: ${membershipsCount} — пользователь будет исключён.\n\n` +
    'Это не бан: если пользователь снова запустит бота, профиль создастся заново.\n\n' +
    '*Это действие нельзя отменить.*'

  const kb = new InlineKeyboard()
    .text('✅ Да, удалить полностью', apCb('u', telegramId, 'del', 'yes'))
    .row()
    .text('‹ Отмена', apCb('u', telegramId))

  await render(ctx, text, kb, true, { replaceOnFailure: true })
}

async function deleteUserFromAdmin(ctx: Context, telegramId: number) {
  try {
    const result = await ap.adminDeleteUser(telegramId, ctx.from?.id)
    if (!result) {
      await showUserCard(ctx, telegramId, { replaceOnFailure: true })
      return
    }

    console.info('admin_deleted_user', {
      adminTelegramId: ctx.from?.id,
      targetUserId: telegramId,
      ...result,
      deletedAt: new Date(),
    })
    const ui = webNavigation.getStore()
    if (ui) ui.userDeleted = true
    const session = getSession(ctx)
    if (session.usersSearch) await runUserSearch(ctx, session.usersSearch)
    else await showUserList(ctx, session.usersPage || 0, { replaceOnFailure: true })
  } catch (error) {
    console.error('Admin user deletion failed:', {
      adminTelegramId: ctx.from?.id,
      targetUserId: telegramId,
      error,
    })
    await showAdminActionError(ctx, 'Не удалось удалить пользователя. Попробуйте ещё раз.')
  }
}

async function handleDeleteUserCallback(ctx: Context, telegramId: number, confirmed: boolean) {
  try {
    if (confirmed) await deleteUserFromAdmin(ctx, telegramId)
    else await showDeleteUserConfirm(ctx, telegramId)
  } catch (error) {
    console.error('Admin user deletion screen failed:', {
      adminTelegramId: ctx.from?.id,
      targetUserId: telegramId,
      error,
    })
    await showAdminActionError(ctx, 'Не удалось открыть удаление пользователя.')
  }
}

async function promptEditUserField(ctx: Context, telegramId: number, field: string) {
  getSession(ctx).adminPanelInput = { mode: 'edit_user_field', telegramId, field } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('u', telegramId))
  await render(ctx, `Введи новое значение для "${field}":`, kb, false)
}

async function promptAddUserToTeam(ctx: Context, telegramId: number) {
  const web = webNavigation.getStore()
  if (web) web.picker = { kind: 'team', telegramId }
  else getSession(ctx).adminPanelInput = { mode: 'add_user_to_team', telegramId } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('u', telegramId))
  await render(ctx, 'Введи название команды для поиска:', kb, false)
}

async function showRemoveUserFromTeamMenu(ctx: Context, telegramId: number) {
  const teams = await ap.adminGetTeamsForUser(telegramId)
  const kb = new InlineKeyboard()
  for (const t of teams) {
    kb.text(`❌ ${t.name}`, apCb('u', telegramId, 'rmteam', t._id.toString())).row()
  }
  kb.text('‹ Назад', apCb('u', telegramId))
  await render(ctx, 'Из какой команды убрать?', kb, false)
}

// ==================== КОМАНДЫ: список / поиск ====================

async function showTeamList(ctx: Context, page: number): Promise<void> {
  const { teams, total, totalPages } = await ap.adminListTeams(page)
  if (page > 0 && !teams.length) return showTeamList(ctx, Math.max(0, totalPages - 1))
  getSession(ctx).teamsPage = page
  getSession(ctx).teamsSearch = undefined

  const kb = new InlineKeyboard()
  for (const t of teams) {
    kb.text(`${t.name} · ${t.members.length}👤`.slice(0, 60), apCb('t', t._id.toString())).row()
  }

  kb.text('🔎 Поиск', apCb('search_t')).row()

  paginationRow(kb, page, totalPages, 'tl')
  kb.text('‹ Меню', apCb('menu'))

  const text = teams.length
    ? `🏘 Команды: ${total} всего (стр. ${page + 1}/${totalPages}, по ${PAGE_SIZE} на странице)`
    : 'Команд пока нет.'
  await render(ctx, text, kb, false)
}

async function promptSearchTeams(ctx: Context) {
  getSession(ctx).adminPanelInput = { mode: 'search_team' } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('tl', 0))
  await render(ctx, 'Введи название команды или telegram ID администратора:', kb, false)
}

async function runTeamSearch(ctx: Context, query: string) {
  getSession(ctx).teamsSearch = query
  const teams = await ap.adminSearchTeams(query)
  if (teams.length === 0) {
    await render(ctx, 'Ничего не найдено.', new InlineKeyboard().text('К списку', apCb('tl', 0)), false)
    return
  }
  const kb = new InlineKeyboard()
  for (const t of teams) {
    kb.text(`${t.name} · ${t.members.length}👤`.slice(0, 60), apCb('t', t._id.toString())).row()
  }
  kb.text('‹ Меню', apCb('menu'))
  await render(ctx, `Найдено: ${teams.length}`, kb, false)
}

// ==================== КАРТОЧКА КОМАНДЫ (как у юзеров + админ-блок) ====================

async function showTeamCard(
  ctx: Context,
  teamId: string,
  back?: { label: string; callback: string; requestId?: string },
  renderOptions: RenderOptions = {}
) {
  const team = await ap.adminGetTeam(teamId)
  if (!team) {
    await render(
      ctx,
      'Команда не найдена. Возможно, она была удалена после подачи заявки.',
      new InlineKeyboard().text(back?.label || '‹ Меню', back?.callback || apCb('menu')),
      false,
      renderOptions
    )
    return
  }

  const [profiles, devices] = await Promise.all([
    UserModel.find({ telegramId: { $in: [team.ownerId, ...team.members.map(m => m.telegramId)] } })
      .select('telegramId fio username').lean(),
    listTeamDevices(teamId),
  ])
  const byId = new Map(profiles.map(p => [p.telegramId, p]))
  const owner = byId.get(team.ownerId)
  const web = webNavigation.getStore()
  if (web) {
    const person = (id: number) => ({ id, name: byId.get(id)?.fio || 'Без имени', username: byId.get(id)?.username })
    web.card = {
      kind: 'team', id: teamId, name: team.name, owner: person(team.ownerId),
      members: team.members.map(m => ({
        ...person(m.telegramId),
        canOwn: m.telegramId !== team.ownerId && m.status === 'active' && byId.has(m.telegramId),
      })),
      devices: devices.map(d => d.name + ' · поток №' + d.flowNumber),
      products: TEAM_PRODUCT_IDS.map(id => {
        const sub = team.subscriptions.get(id)
        const meta = id === 'propresenter' ? sub?.meta : undefined
        return {
          id, name: productName(id), status: statusText(sub?.status),
          ...(sub?.status === 'active' && { days: getDaysLeft(sub.expiresAt), expiry: formatDate(sub.expiresAt) }),
          flow: meta?.flowNumber, login: meta?.email, password: meta?.password, chat: !!meta?.chatLink,
        }
      }),
    }
  }

  let text = new FormattedString('')
    .plain('👥 ')
    .bold(team.name)
    .plain('\n👑 Администратор команды: ')
    .plain(owner?.fio || 'не найден')
    .plain(' (')
    .code(String(team.ownerId))
    .plain(')\n💬 Username: ')
    .plain(owner?.username ? `@${owner.username}` : 'нет')
    .plain('\n━━━━━━━━━━━━━━\n')
    .bold('Подписки:')
    .plain('\n\n')

  for (const productId of TEAM_PRODUCT_IDS) {
    const sub: any = team.subscriptions.get(productId)
    const emoji = PRODUCT_EMOJI[productId] || '📦'
    const productIconId = PRODUCT_CUSTOM_EMOJI_IDS[productId]
    const statusIconId = statusCustomEmojiId(sub?.status)

    text = productIconId ? text.emoji(emoji, productIconId) : text.plain(emoji)
    text = text.plain(' ').bold(productName(productId)).plain('\n┗ Статус: ')
    text = statusIconId
      ? text.emoji(statusDot(sub?.status), statusIconId)
      : text.plain(statusDot(sub?.status))
    text = text.plain(` ${statusText(sub?.status)}\n`)

    if (sub?.status === 'active') {
      text = text.plain(
        `┗ Осталось: ${getDaysLeft(sub.expiresAt)} дн. (до ${formatDate(sub.expiresAt)})\n`
      )
    }

    if (productId === 'propresenter' && sub?.meta) {
      if (sub.meta.flowNumber) text = text.plain(`┗ Поток: №${sub.meta.flowNumber}\n`)
      if (sub.meta.email) text = text.plain('┗ Логин: ').code(sub.meta.email).plain('\n')
      if (sub.meta.password) text = text.plain('┗ Пароль: ').code(sub.meta.password).plain('\n')
      if (sub.meta.chatLink) text = text.plain('┗ Чат: есть\n')
    }
    if (productId === 'propresenter') {
      text = text.emoji('🖥', DEVICE_ICON).plain(` Устройства: ${devices.length}\n`)
      for (const device of devices) text = text.plain(`   ┗ ${device.name} · поток №${device.flowNumber}\n`)
    }
    text = text.plain('\n')
  }

  text = text.plain('━━━━━━━━━━━━━━\n').bold(`Состав (${team.members.length}):`).plain('\n')

  for (const m of team.members) {
    const mu = byId.get(m.telegramId)
    const role = m.telegramId === team.ownerId ? '👑' : '👤'
    const username = mu?.username ? `@${mu.username}` : 'нет'
    text = text
      .plain(`${role} ${mu?.fio || 'без имени'} · `)
      .code(String(m.telegramId))
      .plain(` · username: ${username}\n`)
  }

  // ---- клавиатура ----
  const kb = new InlineKeyboard()

  for (const productId of TEAM_PRODUCT_IDS) {
    const sub: any = team.subscriptions.get(productId)
    const callback = apCb('t', teamId, productId)
    kb.text(`${productName(productId)} ${statusDot(sub?.status)}`, callback)
      .icon(PRODUCT_CUSTOM_EMOJI_IDS[productId])
      .row()
  }

  kb.text('Устройства', `dv:team_devices:${teamId}`).icon(DEVICE_ICON).row()

  kb.text('➕ Добавить участника', apCb('t', teamId, 'mem', 'add'))
  kb.text('➖ Удалить участника', apCb('t', teamId, 'mem', 'rmmenu'))
  kb.row()
  kb.text('👑 Передать права администратора', apCb('t', teamId, 'owner'))
  kb.text('✏️ Название', apCb('t', teamId, 'edit', 'name'))
  kb.row()
  kb.url('👤 Открыть Telegram-профиль', `tg://user?id=${team.ownerId}`).row()
  kb.text('🗑 Удалить команду', apCb('t', teamId, 'delete')).row()
  kb.text(back?.label || '‹ К списку', back?.callback || apCb('tl', 0))

  await render(ctx, text, kb, true, renderOptions)
}

/** Открывает карточку команды новым сообщением — используется из топика поддержки. */
export async function showAdminTeamCard(ctx: Context, teamId: string) {
  await showTeamCard(ctx, teamId, undefined, { forceNew: true })
}

async function promptEditTeamName(ctx: Context, teamId: string) {
  getSession(ctx).adminPanelInput = { mode: 'edit_team_name', teamId } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('t', teamId))
  await render(ctx, 'Введи новое название команды:', kb, false)
}

async function promptTransferOwnership(ctx: Context, teamId: string) {
  getSession(ctx).adminPanelInput = { mode: 'transfer_ownership', teamId } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('t', teamId))
  await render(
    ctx,
    'Введи telegram ID нового администратора (если он не в команде — добавится автоматически):',
    kb,
    false
  )
}

async function promptAddTeamMember(ctx: Context, teamId: string) {
  getSession(ctx).adminPanelInput = { mode: 'add_team_member', teamId } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('t', teamId))
  await render(ctx, 'Введи telegram ID пользователя для добавления в команду:', kb, false)
}

async function showRemoveMemberMenu(ctx: Context, teamId: string) {
  const team = await ap.adminGetTeam(teamId)
  if (!team) return
  const kb = new InlineKeyboard()
  for (const m of team.members) {
    if (m.telegramId === team.ownerId) continue // администратора тут не удаляем
    const mu = await ap.adminGetUser(m.telegramId)
    kb.text(`❌ ${mu?.fio || m.telegramId}`, apCb('t', teamId, 'mem', 'rm', m.telegramId)).row()
  }
  kb.text('‹ Назад', apCb('t', teamId))
  await render(ctx, 'Кого удалить из команды?', kb, false)
}

// ==================== ПОДПИСКА КОМАНДЫ (карточка продукта) ====================

async function showTeamProductCard(ctx: Context, teamId: string, product: string, renderOptions: RenderOptions = {}) {
  const team = await ap.adminGetTeam(teamId)
  const sub: any = team?.subscriptions.get(product)
  const web = webNavigation.getStore()
  if (web) web.fields = {
    title: productName(product), product, permission: 'teams.edit', rows: [
      { label: 'Статус', value: statusText(sub?.status) },
      { label: 'Действует до', value: formatDate(sub?.expiresAt), callback: apCb('t', teamId, product, 'dt') },
      ...(product === 'propresenter' ? [
        { label: 'Поток', value: String(sub?.meta?.flowNumber || '—'), callback: apCb('t', teamId, product, 'assign') },
        { label: 'Логин', value: sub?.meta?.email || '—' },
        { label: 'Пароль', value: sub?.meta?.password || '—', secret: true },
        { label: 'Чат', value: sub?.meta?.chatLink ? 'Подключён' : 'Нет' },
      ] : []),
    ],
  }
  const productEmoji = PRODUCT_EMOJI[product] || '📦'
  const productIconId = PRODUCT_CUSTOM_EMOJI_IDS[product]
  const statusIconId = statusCustomEmojiId(sub?.status)

  let text = new FormattedString('')
  text = productIconId ? text.emoji(productEmoji, productIconId) : text.plain(productEmoji)
  text = text.plain(' ').bold(productName(product)).plain(' — команда\n\nСтатус: ')
  text = statusIconId
    ? text.emoji(statusDot(sub?.status), statusIconId)
    : text.plain(statusDot(sub?.status))
  text = text
    .plain(` ${statusText(sub?.status)}\n`)
    .plain(`Действует до: ${formatDate(sub?.expiresAt)}\n`)

  if (product === 'propresenter') {
    text = text
      .plain(`Поток: ${sub?.meta?.flowNumber ? '№' + sub.meta.flowNumber : '—'}\nЛогин: `)
      .code(sub?.meta?.email || '—')
      .plain('\nПароль: ')
      .code(sub?.meta?.password || '—')
      .plain(`\nСсылка на чат: ${sub?.meta?.chatLink ? 'задана' : '—'}\n`)
  }

  const kb = new InlineKeyboard()

  if (product === 'propresenter') {
    kb.text('➕ Добавить поток', apCb('t', teamId, product, 'assign')).row()
    kb.text('♻️ Сбросить поток', apCb('t', teamId, product, 'rs')).row()
    kb.text('‹ К команде', apCb('t', teamId))
    await render(ctx, text, kb, true, renderOptions)
    return
  }

  kb.text(
    sub?.status === 'active' ? '🔁 Продлить ещё на 1 год' : '➕ Добавить подписку (на 1 год)',
    apCb('t', teamId, product, 'ex')
  ).row()
  kb.text('📅 Изменить дату окончания', apCb('t', teamId, product, 'dt')).row()

  kb.text('⏳ Отметить "на проверке"', apCb('t', teamId, product, 'st', 'pending'))
  // kb.text('🚫 Отклонить', apCb('t', teamId, product, 'st', 'rejected'))
  kb.row()
  kb.text('♻️ Сбросить (нет подписки)', apCb('t', teamId, product, 'rs')).row()
  kb.text('‹ К команде', apCb('t', teamId))

  await render(ctx, text, kb, true, renderOptions)
}

async function promptSetTeamSubDate(ctx: Context, teamId: string, product: string) {
  getSession(ctx).adminPanelInput = { mode: 'set_team_sub_date', teamId, product } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('t', teamId, product))
  await render(ctx, 'Введи дату в формате ДД.ММ.ГГГГ (или "-" чтобы очистить):', kb, false)
}

async function promptAssignTeamStream(ctx: Context, teamId: string) {
  getSession(ctx).adminPanelInput = { mode: 'assign_team_stream', teamId } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('t', teamId, 'propresenter'))
  await render(ctx, 'Введи номер потока (например, 10 или «Поток №10»):', kb, false)
}

function parseFlowNumberInput(text: string): number {
  const match = text.trim().match(/^(?:поток\s*)?[#№]?\s*(\d+)$/i)
  const flowNumber = match ? Number(match[1]) : NaN
  if (!Number.isSafeInteger(flowNumber) || flowNumber <= 0) {
    throw new Error('Введи номер потока, например: 10 или «Поток №10»')
  }
  return flowNumber
}

// ==================== ПОТОКИ PROPRESENTER (справочник, не привязан к юзеру) ====================

async function showStreamsMenu(ctx: Context) {
  if (webNavigation.getStore()) return showStreamsList(ctx)
  const kb = new InlineKeyboard()
    .text('Потоки', apCb('streams')).icon(ADMIN_MANAGEMENT_ICONS.streams).row()
    .text('📊 Сборы', apCb('collections', 0)).row()
    .text('➕ Новый поток', apCb('stream_new')).row()
    .text('‹ Меню', apCb('menu'))
  await render(ctx, 'Потоки ProPresenter', kb, false)
}

async function showRenewalCollections(ctx: Context, page: number) {
  const safePage = Number.isSafeInteger(page) && page >= 0 ? page : 0
  const filter = { status: 'active', groupMessageId: { $gt: 0 } }
  const [active, total] = await Promise.all([
    ProPresenterRenewalCampaignModel.find(filter).sort({ createdAt: -1 }).skip(safePage * 10).limit(10),
    ProPresenterRenewalCampaignModel.countDocuments(filter),
  ])
  const campaigns = await Promise.all(active.map(async (campaign) => {
    await reconcileRenewalDevices(campaign)
    const stats = renewalStats(await ProPresenterRenewalSeatModel.find({ campaignId: campaign.id }))
    return { campaign, stats }
  }))
  const kb = new InlineKeyboard()
  for (const { campaign, stats } of campaigns) {
    const mark = renewalDecisionsFinal(stats) ? '✅ Готов' : '⏳'
    kb.text(`${mark} Поток №${campaign.flowNumber} · ${stats.paid}/${stats.total}`, apCb('collection', campaign.id)).row()
  }
  if (safePage > 0) kb.text('‹ Назад', apCb('collections', safePage - 1))
  if (total > (safePage + 1) * 10) kb.text('Далее ›', apCb('collections', safePage + 1))
  if (safePage > 0 || total > (safePage + 1) * 10) kb.row()
  kb.text('‹ Потоки ProPresenter', apCb('streams_home'))
  await render(ctx, total ? 'Идут сборы ProPresenter. ✅ Готов — все оплатили или отказались; подтверди дату, чтобы завершить. ⏳ — ждём решения или оплаты.' : 'Сейчас нет потоков, по которым идёт сбор.', kb, false)
}

async function showRenewalCollection(ctx: Context, campaignId: string) {
  const campaign = await getRenewalCampaign(campaignId)
  if (!campaign) throw new Error('Сбор не найден')
  if (campaign.status === 'active') await reconcileRenewalDevices(campaign)
  const seats = await ProPresenterRenewalSeatModel.find({ campaignId })
  const stats = renewalStats(seats)
  const web = webNavigation.getStore()
  if (web) {
    const owners = new Map<number, string>()
    if (seats.length && ctx.from && await hasAdminPermission(ctx.from.id, 'users.view')) {
      const ids = [...new Set(seats.map(seat => seat.ownerId))]
      const people = await UserModel.find({ telegramId: { $in: ids } }).select('telegramId fio').lean()
      for (const person of people) if (person.fio) owners.set(person.telegramId, person.fio)
    }
    web.renewalGroups = renewalListGroups(seats, owners)
  }
  const text = [
    `📡 Поток №${campaign.flowNumber} · ${campaign.status === 'completed' ? 'сбор завершён' : 'сбор идёт'}`,
    `Текущая дата потока: ${formatDate((await ap.adminGetStream(campaign.flowNumber))?.expiresAt)}`,
    `Дата продления: ${formatDate(campaign.targetEndsAt)}`,
    `Устройств в сборе: ${stats.total}`,
    `💸 Оплачено: ${stats.paid}/${stats.total}`,
    `🧾 Чек на проверке: ${stats.pending}`,
    `👍 Ждём оплату: ${stats.yes}`,
    `👎 Не продлевают: ${stats.no}`,
    `🤷 Без ответа: ${stats.silent}`,
    campaign.status === 'active' && renewalDecisionsFinal(stats) ? '✅ Все решения приняты. Подтверди дату, чтобы завершить сбор.' : '',
    ...(web ? [] : ['', renewalListsText(campaign, seats)]),
  ].join('\n').slice(0, 4000)
  const kb = new InlineKeyboard()
  const manage = ctx.from && await hasAdminPermission(ctx.from.id, 'streams.edit')
  if (manage && campaign.status === 'active' && stats.total > 0) kb.text(renewalDecisionsFinal(stats) ? '✅ Подтвердить дату и завершить' : '✅ Завершить сбор досрочно', apCb('collection', campaignId, 'finish')).row()
  if (manage && (campaign.status === 'completed' || stats.total > 0)) kb.text(campaign.status === 'completed' ? '📅 Изменить дату продления' : '📅 Указать дату продления', apCb('collection', campaignId, 'date')).row()
  if (manage && campaign.status === 'completed') kb.text('↩️ Возобновить сбор', apCb('collection', campaignId, 'reopen')).row()
  kb.text('👥 Команды потока', apCb('collection', campaignId, 'teams')).row()
  kb.text(campaign.status === 'completed' ? '‹ К потоку' : '‹ Сборы', campaign.status === 'completed' ? apCb('stream', campaign.flowNumber) : apCb('collections', 0))
  await render(ctx, text, kb, false)
}

async function promptRenewalDate(ctx: Context, campaignId: string, finishRenewal: boolean) {
  const campaign = await getRenewalCampaign(campaignId)
  if (!campaign || !['active', 'completed'].includes(campaign.status)) throw new Error('Сбор не найден')
  getSession(ctx).adminPanelInput = { mode: 'renewal_date', campaignId, finishRenewal } as ApInput
  await render(ctx, `Поток №${campaign.flowNumber}. Введи дату продления в формате ДД.ММ.ГГГГ. ${campaign.status === 'completed' ? 'Она изменит дату потока и оплаченных команд.' : 'До завершения сбора она сохранится как плановая; дата потока пока не изменится.'}`, new InlineKeyboard().text('‹ Отмена', apCb('collection', campaignId)), false)
}

async function getStreamCounts(flowNumber: number) {
  const [teamCount, userIds] = await Promise.all([
    ap.adminGetStreamOccupancy(flowNumber),
    ap.adminGetUserIdsInStream(flowNumber),
  ])

  return { teamCount, userCount: userIds.length }
}

async function showStreamsList(ctx: Context) {
  const streams = await ap.adminGetAllStreams()
  const streamCounts = await ap.adminGetAllStreamCounts(streams.map((stream) => stream.flowNumber))
  const kb = new InlineKeyboard()
  const web = webNavigation.getStore()
  const collecting = new Set(web ? await ProPresenterRenewalCampaignModel.distinct('flowNumber', {
    status: 'active', groupMessageId: { $gt: 0 },
  }) : [])
  if (web) {
    web.proStreams = []
    if (await isSuperAdmin(ctx.from!.id)) kb.text('Цены', apCb('stream_prices')).row()
    kb.text('Сборы', apCb('collections', 0)).row().text('Новый поток', apCb('stream_new')).row()
  }
  for (const s of streams) {
    const statusIcon = s.status === 'active' ? '5433776994066111727' : '5433942135558643707'
    const { teamCount, userCount } = streamCounts.get(s.flowNumber) || { teamCount: 0, userCount: 0 }
    web?.proStreams?.push({
      number: s.flowNumber, collecting: collecting.has(s.flowNumber), active: s.status === 'active', expires: s.expiresAt ? formatDate(s.expiresAt) : null,
      teams: teamCount, users: userCount, capacity: s.capacity || 30,
    })
    kb.text(
      `Поток #${s.flowNumber} · команд: ${teamCount} · пользователей: ${userCount}`,
      apCb('stream', s.flowNumber)
    ).icon(statusIcon).row()
  }
  kb.text('‹ Назад', apCb('streams_home'))

  const text = streams.length ? 'Потоки ProPresenter (из БД):' : 'Потоков пока нет.'
  await render(ctx, text, kb, false)
}

function priceRows(flow: number, prices: ReturnType<typeof streamPrices>) {
  const fields: StreamPriceField[] = flow ? ['renewalUsd'] : ['connectionUsd', 'renewalUsd']
  return fields.map(field => ({
    label: streamPriceLabels[field], value: prices[field] + ' $' + (field === 'renewalUsd' ? ' · ' + prices.renewalRub + ' ₽' : ''),
    draft: String(prices[field]),
    callback: flow ? apCb('stream', flow, 'edit', field) : apCb('stream_prices', field),
  }))
}

async function showDefaultPrices(ctx: Context) {
  const rows = priceRows(0, streamPrices())
  const web = webNavigation.getStore()
  const title = 'Цены по умолчанию за устройство в год'
  if (web) web.fields = { title, product: 'propresenter', permission: 'streams.edit', rows }
  const kb = new InlineKeyboard()
  for (const row of rows) kb.text(row.label, row.callback).row()
  kb.text('‹ К потокам', apCb('streams'))
  await render(ctx, title + '\n' + rows.map(row => row.label + ' · ' + row.value).join('\n'), kb, false)
}

async function showStreamCard(ctx: Context, flowNumber: number) {
  const s = await ap.adminGetStream(flowNumber)
  if (!s) {
    await render(ctx, 'Поток не найден', new InlineKeyboard().text('‹ Меню', apCb('menu')))
    return
  }

  const { teamCount, userCount } = await getStreamCounts(flowNumber)
  const activeRenewal = await getActiveRenewalForFlow(flowNumber)
  const renewal = activeRenewal?.groupMessageId ? activeRenewal : null
  const completedRenewal = await ProPresenterRenewalCampaignModel.findOne({ flowNumber, status: 'completed' }).sort({ completedAt: -1 })
  const devices = await listFlowDevices(flowNumber)
  const web = webNavigation.getStore()
  const prices = await isSuperAdmin(ctx.from!.id) ? priceRows(flowNumber, streamPrices(s)) : []
  if (web) web.proStream = {
    view: 'card', number: flowNumber, active: s.status === 'active',
    teams: teamCount, users: userCount, devices: devices.length,
  }
  if (web) web.fields = {
    title: 'Поток №' + flowNumber, product: 'propresenter', permission: 'streams.edit',
    rows: [
      { label: 'Email', value: s.email, callback: apCb('stream', flowNumber, 'edit', 'email') },
      { label: 'Пароль', value: s.password, secret: true, callback: apCb('stream', flowNumber, 'edit', 'password') },
      { label: 'Ссылка на чат', value: s.chatLink || '—', callback: apCb('stream', flowNumber, 'edit', 'chatLink') },
      ...prices,
      { label: 'Вместимость', value: String(s.capacity || 30), callback: apCb('stream', flowNumber, 'edit', 'capacity') },
      { label: 'Действует до', value: formatDate(s.expiresAt), callback: apCb('stream', flowNumber, 'date') },
      { label: 'ID чата для опроса', value: String(s.chatId || 'Не привязан') },
    ],
  }

  const text =
    `📡 *Поток #${s.flowNumber}*\n` +
    `Email: \`${escapeMd(s.email)}\`\n` +
    `Пароль: \`${escapeMd(s.password)}\`\n` +
    `Чат: ${s.chatLink || '—'}\n` +
    prices.map(row => row.label + ' · ' + row.value).join('\n') + '\n' +
    `Команд в потоке: ${teamCount}\n` +
    `Пользователей в потоке: ${userCount}\n` +
    `Устройств: ${devices.length}${devices.length ? ` (${devices.slice(0, 5).map((device) => device.name).join(', ')}${devices.length > 5 ? ` и ещё ${devices.length - 5}` : ''})` : ''}\n` +
    `Действует до: ${formatDate(s.expiresAt)}\n` +
    `ID чата для опроса: ${s.chatId || 'не привязан'}\n` +
    `Статус: ${s.status === 'active' ? '🟢 active' : '🔴 closed'}`

  const kb = new InlineKeyboard()
    .text('✏️ Email', apCb('stream', flowNumber, 'edit', 'email'))
    .text('✏️ Пароль', apCb('stream', flowNumber, 'edit', 'password'))
    .row()
    .text('✏️ Ссылка на чат', apCb('stream', flowNumber, 'edit', 'chatLink'))
    .row()
    .text('✏️ Вместимость', apCb('stream', flowNumber, 'edit', 'capacity'))
    .text('📅 Дата окончания', apCb('stream', flowNumber, 'date'))
    .row()
    .text(
      s.status === 'active' ? '🔴 Закрыть поток' : '🟢 Открыть поток',
      apCb('stream', flowNumber, 'toggle')
    )
    .row()
    .text('👥 Команды в потоке', apCb('stream', flowNumber, 'teams'))
    .row()
    .text('Устройства', `dv:admin:${flowNumber}`).icon(DEVICE_ICON)
    .row()
  if (ctx.from && (await isSuperAdmin(ctx.from.id) || (await hasAdminPermission(ctx.from.id, 'streams.edit') &&
      (await readCampus(flowNumber)).managers.includes(ctx.from.id))))
    kb.text('Campus · ресурсы', 'cp:admin:' + flowNumber).row()
  for (const row of prices) kb.text(row.label, row.callback).row()
  if (!renewal && ctx.from && await hasAdminPermission(ctx.from.id, 'streams.edit')) kb.text('📣 Начать сбор продления', `pr:a:preview:${flowNumber}`)
    .row()
  if (renewal) kb.text('📊 Сбор идёт · Открыть сбор', apCb('collection', renewal.id)).row()
  if (completedRenewal) kb.text('📊 Последний завершённый сбор', apCb('collection', completedRenewal.id)).row()
  kb
    .text('🗑 Удалить поток', apCb('stream', flowNumber, 'delete'))
    .row()
    .text('‹ К списку потоков', apCb('streams'))

  await render(ctx, text, kb)
}

async function promptEditStreamField(ctx: Context, flowNumber: number, field: string) {
  getSession(ctx).adminPanelInput = { mode: 'stream_field', flowNumber, field } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', flowNumber ? apCb('stream', flowNumber) : apCb('stream_prices'))
  if (field === 'connectionUsd' || field === 'renewalUsd')
    return render(ctx, streamPriceLabels[field] + ' · введи цену за устройство в год', kb, false)
  await render(ctx, `Введи новое значение для "${field}":`, kb, false)
}

async function promptSetStreamDate(ctx: Context, flowNumber: number) {
  getSession(ctx).adminPanelInput = { mode: 'stream_date', flowNumber } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('stream', flowNumber))
  await render(
    ctx,
    'Введи дату окончания потока в формате ДД.ММ.ГГГГ (или "-" чтобы очистить):',
    kb,
    false
  )
}

async function showDeleteStreamConfirm(ctx: Context, flowNumber: number) {
  const kb = new InlineKeyboard()
    .text('✅ Да, удалить', apCb('stream', flowNumber, 'delete_confirm'))
    .row()
    .text('‹ Отмена', apCb('stream', flowNumber))
  await render(
    ctx,
    `Удалить поток #${flowNumber}? Действие необратимо.\n\nКоманды, которые уже сидят в этом потоке, не отвяжутся автоматически — их подписку потом нужно будет поправить вручную.`,
    kb,
    false
  )
}

async function showStreamTeamsMenu(ctx: Context, flowNumber: number, campaignId?: string) {
  const [teams, userIds] = await Promise.all([
    ap.adminGetTeamsInStream(flowNumber),
    ap.adminGetUserIdsInStream(flowNumber),
  ])

  const kb = new InlineKeyboard()
  const ui = webNavigation.getStore()
  const showProfiles = ui && ctx.from && await hasAdminPermission(ctx.from.id, 'users.view')
  if (ui) ui.streamRows = {}
  if (ui && !campaignId) {
    const stream = await ap.adminGetStream(flowNumber)
    if (!stream) throw new Error('Поток не найден')
    ui.proStream = {
      view: 'teams', number: flowNumber, active: stream.status === 'active',
      teams: teams.length, users: userIds.length, capacity: stream.capacity || 30,
    }
  }
  for (const t of teams) {
    const owner = await ap.adminGetUser(t.ownerId)
    const label = `👥 ${t.name} (${owner?.fio || t.ownerId})`
    const callback = campaignId ? apCb('ct', campaignId, t._id.toString()) : apCb('stream', flowNumber, 'team', t._id.toString())
    if (ui?.streamRows) ui.streamRows[callback] = {
      name: t.name, ...(showProfiles && { personId: t.ownerId, owner: owner?.fio || 'Администратор' }),
    }
    kb.text(label.slice(0, 60), callback).row()
  }
  if (!campaignId) kb.text('➕ Добавить команду в поток', apCb('stream', flowNumber, 'addteam')).row()
  kb.text(campaignId ? '‹ К сбору' : '‹ К потоку', campaignId ? apCb('collection', campaignId) : apCb('stream', flowNumber))

  const text = teams.length
    ? `👥 Команды в потоке #${flowNumber}\n\nКоманд: ${teams.length}\nПользователей: ${userIds.length}\n\nНажми на команду, чтобы открыть её карточку.`
    : `В потоке #${flowNumber} пока нет команд.\nПользователей: 0.`

  await render(ctx, text, kb, false)
}

async function promptAddTeamToStream(ctx: Context, flowNumber: number) {
  getSession(ctx).adminPanelInput = { mode: 'add_team_to_stream', flowNumber } as ApInput
  const kb = new InlineKeyboard().text('‹ Назад', apCb('stream', flowNumber, 'teams'))
  await render(ctx, 'Введи название команды для поиска:', kb, false)
}

async function startNewStream(ctx: Context) {
  getSession(ctx).adminPanelInput = { mode: 'stream_new', step: 'email', draft: {} } as ApInput
  const kb = new InlineKeyboard().text('‹ Отмена', apCb('streams_home'))
  await render(ctx, 'Новый поток. Введи email:', kb, false)
}

// ==================== ДИСПЕТЧЕР CALLBACK'ОВ ====================

/** Вызывать первой строкой в bot.on('callback_query:data', ...). */
export async function handleAdminPanelCallback(ctx: Context, data: string): Promise<boolean> {
  if (!isAdminPanelCallback(data)) return false
  if (data === 'ap:tuts' || data.startsWith('ap:tuts:')) return handleTutorialAdminCallback(ctx, data)
  if (!(await guard(ctx))) return true

  // Любая кнопка админ-панели завершает предыдущий режим текстового ввода.
  // Благодаря этому «Назад» действительно отменяет назначение/редактирование.
  const session = getSession(ctx)
  const pendingWaitlistDraft = session.adminPanelInput?.mode === 'waitlist_stream_new'
    ? session.adminPanelInput : undefined
  if (session) session.adminPanelInput = undefined

  const [scope, ...rest] = parseAdminPanelCallback(data)
  const permission = callbackPermission(scope, rest)
  if (permission) {
    try {
      await requireAdminPermission(ctx.from!.id, permission)
    } catch {
      await ctx.answerCallbackQuery({ text: '⛔ Недостаточно прав для выполнения этого действия.', show_alert: true }).catch(() => {})
      return true
    }
  }
  const openSeparately = isAuditShortcutMessage(ctx)

  try {
    switch (scope) {
      case 'menu':
        await showAdminPanelMenu(ctx)
        break
      case 'subs':
        await showSubscriptions(ctx)
        break
      case 'sub': {
        const id = rest[0]
        if (rest[1] === 'edit') await showSubscriptionEdit(ctx, id)
        else if (rest[1] === 'price') await promptSubscriptionPrice(ctx, id)
        else if (rest[1] === 'save') {
          if (id === 'propresenter') await setDefaultStreamPrice('connectionUsd', parseStreamPrice(rest[2] || ''))
          else if (isCampusAddon(id)) await setProductPrice(id, Math.round(parseStreamPrice(rest[2] || '') * 100))
          else await setProductPrice(id, validatePriceRub(rest[2] || ''))
          await showSubscriptionEdit(ctx, id)
        } else await showSubscription(ctx, id)
        break
      }
      case 'subteams':
        await showSubscriptionTeams(ctx, rest[0], Number(rest[1] || 0))
        break
      case 'subteam':
        await showTeamCard(ctx, rest[2], { label: '‹ К командам подписки', callback: apCb('subteams', rest[0], rest[1]) })
        break
      case 'admins':
        if (rest[0] === 'add' && rest[1]) await promptAdminId(ctx, rest[1] as AdminRole)
        else if (rest[0] === 'add') await promptAddAdmin(ctx)
        else await showAdmins(ctx)
        break
      case 'admin': {
        const telegramId = Number(rest[0])
        if (rest[1] === 'add') {
          const role = rest[2] as AdminRole
          await upsertAdminAccess({ telegramId, role, permissions: [], actorId: ctx.from!.id })
          await showAdminAdded(ctx, telegramId, role)
        } else if (rest[1] === 'roles') {
          await showAdminRolePicker(ctx, telegramId)
        } else if (rest[1] === 'setrole') {
          await upsertAdminAccess({ telegramId, role: rest[2] as AdminRole, permissions: [], changeOnly: true, actorId: ctx.from!.id })
          await showAdminAccessCard(ctx, telegramId)
        } else if (rest[1] === 'rights') {
          await showAdminPermissions(ctx, telegramId)
        } else if (rest[1] === 'pc') {
          await showAdminPermissions(ctx, telegramId)
        } else if (rest[1] === 'pt') {
          const permission = rest[2] as AdminPermissionKey
          const current = (await listAdminAccess()).find((item) => item.telegramId === telegramId)
          await setAdminPermission({ telegramId, permission, enabled: !current?.permissions.includes(permission), actorId: ctx.from!.id })
          await showAdminPermissions(ctx, telegramId)
        } else if (rest[1] === 'restore') {
          await restoreAdminAccess(telegramId, ctx.from!.id)
          await showAdminAccessCard(ctx, telegramId)
        } else if (rest[1] === 'confirmremove') {
          const kb = new InlineKeyboard()
            .text('Удалить', apCb('admin', telegramId, 'remove')).row()
            .text('Отмена', apCb('admin', telegramId))
          await render(ctx, `Убрать сотрудника с ID ${telegramId} из списка и закрыть доступ к CRM? Личный кабинет и команды сохранятся.`, kb, false)
        } else if (rest[1] === 'disable' || rest[1] === 'remove') {
          await disableAdminAccess(telegramId, ctx.from!.id, rest[1] === 'remove')
          await showAdmins(ctx)
        } else {
          await showAdminAccessCard(ctx, telegramId)
        }
        break
      }

      // ---- юзеры ----
      case 'ul':
        await showUserList(ctx, Number(rest[0] || 0))
        break
      case 'search_u':
        await promptSearchUsers(ctx)
        break
      case 'u': {
        const telegramId = Number(rest[0])
        const action = rest[1]
        if (!Number.isSafeInteger(telegramId) || telegramId <= 0) {
          await render(
            ctx,
            'Некорректный идентификатор пользователя',
            new InlineKeyboard().text('‹ К списку', apCb('ul', 0)),
            false,
            { replaceOnFailure: true }
          )
        } else if (!action) {
          await showUserCard(ctx, telegramId, openSeparately ? { forceNew: true } : {})
        }
        else if (action === 'register') {
          const user = await ap.adminGetUser(telegramId)
          if (!user || !ctx.from) throw new Error('Пользователь не найден')
          await completeRegistration(user, ctx.from.id)
          await showUserCard(ctx, telegramId)
        }
        else if (action === 'edit') await promptEditUserField(ctx, telegramId, rest[2])
        else if (action === 'ct') await handleCreateTeamCallback(ctx, telegramId, rest[2])
        else if (action === 'del') {
          await handleDeleteUserCallback(ctx, telegramId, rest[2] === 'yes')
        } else if (action === 'addteam') await promptAddUserToTeam(ctx, telegramId)
        else if (action === 'rmteam_menu') await showRemoveUserFromTeamMenu(ctx, telegramId)
        else if (action === 'rmteam') {
          await ap.adminRemoveTeamMember(rest[2], telegramId, ctx.from?.id)
          await showUserCard(ctx, telegramId)
        } else if (action === 'addteam_pick') {
          await ap.adminAddTeamMember(rest[2], telegramId, ctx.from?.id)
          await showUserCard(ctx, telegramId)
        }
        break
      }

      // ---- команды ----
      case 'tl':
        await showTeamList(ctx, Number(rest[0] || 0))
        break
      case 'search_t':
        await promptSearchTeams(ctx)
        break
      case 't': {
        const teamId = rest[0]
        const next = rest[1]

        if (!next) {
          await showTeamCard(ctx, teamId, undefined, openSeparately ? { forceNew: true } : {})
        } else if (next === 'edit') {
          await promptEditTeamName(ctx, teamId)
        } else if (['delete', 'next', 'wait', 'final', 'cancel', 'delete_confirm'].includes(next)) {
          if (webNavigation.getStore()) throw new Error('Открой удаление из карточки команды')
          const team = await ap.adminGetTeam(teamId)
          if (!team) return true
          await confirmTeamDeletion(ctx, teamId, team.name, true, next, rest[2],
            () => showTeamCard(ctx, teamId), () => session.teamsSearch
              ? runTeamSearch(ctx, session.teamsSearch) : showTeamList(ctx, session.teamsPage || 0))
        } else if (next === 'owner') {
          await promptTransferOwnership(ctx, teamId)
        } else if (next === 'mem') {
          const memberAction = rest[2]
          if (memberAction === 'add') await promptAddTeamMember(ctx, teamId)
          else if (memberAction === 'rmmenu') await showRemoveMemberMenu(ctx, teamId)
          else if (memberAction === 'rm') {
            await ap.adminRemoveTeamMember(teamId, Number(rest[3]), ctx.from?.id)
            await showTeamCard(ctx, teamId)
          }
        } else if ((TEAM_PRODUCT_IDS as readonly string[]).includes(next)) {
          const product = next
          const productAction = rest[2]
          if (!productAction) {
            await showTeamProductCard(ctx, teamId, product, openSeparately ? { forceNew: true } : {})
          } else if (product === 'propresenter' && productAction === 'assign') {
            await promptAssignTeamStream(ctx, teamId)
          } else if (product === 'propresenter' && productAction === 'rs') {
            await ap.adminRemoveTeamFromStream(teamId, ctx.from?.id)
            await showTeamProductCard(ctx, teamId, product)
          } else if (product === 'propresenter') {
            throw new Error('Данные ProPresenter редактируются только в разделе потоков')
          } else if (productAction === 'st') {
            await ap.adminSetTeamSubStatus(teamId, product, rest[3], ctx.from?.id)
            await showTeamProductCard(ctx, teamId, product)
          } else if (productAction === 'dt') {
            await promptSetTeamSubDate(ctx, teamId, product)
          } else if (productAction === 'ex') {
            await ap.adminExtendTeamSub(teamId, product, 1, ctx.from?.id)
            await showTeamProductCard(ctx, teamId, product)
          } else if (productAction === 'rs') {
            await ap.adminResetTeamSub(teamId, product, ctx.from?.id)
            await showTeamProductCard(ctx, teamId, product)
          }
        }
        break
      }

      // ---- потоки ----
      case 'streams_home':
        await showStreamsMenu(ctx)
        break
      case 'streams':
        await showStreamsList(ctx)
        break
      case 'collections':
        await showRenewalCollections(ctx, Number(rest[0] === 'active' || rest[0] === 'completed' ? rest[1] || 0 : rest[0] || 0))
        break
      case 'ct': {
        const campaign = await getRenewalCampaign(rest[0])
        if (!campaign) throw new Error('Сбор не найден')
        await showTeamCard(ctx, rest[1], {
          label: `‹ К командам потока #${campaign.flowNumber}`,
          callback: apCb('collection', campaign.id, 'teams'),
        })
        break
      }
      case 'collection': {
        const campaignId = rest[0]
        const action = rest[1]
        if (!action) await showRenewalCollection(ctx, campaignId)
        else if (action === 'teams') {
          const campaign = await getRenewalCampaign(campaignId)
          if (!campaign) throw new Error('Сбор не найден')
          await showStreamTeamsMenu(ctx, campaign.flowNumber, campaignId)
        }
        else if (action === 'finish' || action === 'date') {
          if (action === 'finish') {
            const campaign = await getRenewalCampaign(campaignId)
            if (!campaign || campaign.status !== 'active') throw new Error('Активный сбор не найден')
            await reconcileRenewalDevices(campaign)
            if (!renewalStats(await ProPresenterRenewalSeatModel.find({ campaignId })).total) throw new Error('В сборе нет устройств')
          }
          await promptRenewalDate(ctx, campaignId, action === 'finish')
        }
        else if (action === 'dateok') {
          const date = new Date(Number.parseInt(rest[2], 36))
          if (!Number.isFinite(date.getTime())) throw new Error('Дата не найдена. Введи её заново')
          const campaign = await getRenewalCampaign(campaignId)
          if (!campaign) throw new Error('Сбор не найден')
          if (campaign.status === 'completed') await changeCompletedRenewalDate(ctx.api, campaignId, date, ctx.from!.id)
          else {
            await setRenewalTargetDate(campaignId, date)
            if (rest[3] === 'finish') await completeRenewal(ctx.api, campaignId, ctx.from!.id)
            else await syncRenewalSummary(ctx.api, campaignId)
          }
          await showRenewalCollection(ctx, campaignId)
        } else if (action === 'reopen') {
          await render(ctx, 'Возобновить сбор? Статистика и оплаты сохранятся. Дата потока останется прежней, её можно изменить отдельно.', new InlineKeyboard()
            .text('✅ Возобновить', apCb('collection', campaignId, 'reopenok')).row()
            .text('‹ Отмена', apCb('collection', campaignId)), false)
        } else if (action === 'reopenok') {
          await reopenRenewal(ctx.api, campaignId)
          await showRenewalCollection(ctx, campaignId)
        }
        break
      }
      case 'stream_new':
        await startNewStream(ctx)
        break
      case 'wait': {
        const flowNumber = Number(rest[0])
        if (!flowNumber) await showWaitlistBatches(ctx)
        else if (rest[1] === 'create') await startWaitlistStream(ctx, flowNumber)
        else if (rest[1] === 'publish') {
          if (!pendingWaitlistDraft || pendingWaitlistDraft.flowNumber !== flowNumber || pendingWaitlistDraft.step !== 'preview') throw new Error('Откройте форму создания потока заново')
          await publishWaitlistStream(ctx, flowNumber, pendingWaitlistDraft.draft || {})
        }
        else if (rest[1] === 'field') {
          if (!pendingWaitlistDraft || pendingWaitlistDraft.flowNumber !== flowNumber || pendingWaitlistDraft.step !== 'preview') throw new Error('Откройте форму создания потока заново')
          const prompts: Record<string, string> = { email: 'Введите новый логин (email):', password: 'Введите новый пароль:', chatLink: 'Введите новую ссылку на чат (или "-"):', expiresAt: 'Введите новую дату окончания ДД.ММ.ГГГГ:' }
          const field = rest[2]
          if (!prompts[field]) throw new Error('Поле не найдено')
          session.adminPanelInput = { ...pendingWaitlistDraft, step: field }
          await render(ctx, prompts[field], new InlineKeyboard().text('‹ Отмена', apCb('wait', flowNumber)), false)
        }
        else if (rest[1] === 'edit') await showWaitlistEdit(ctx, flowNumber)
        else if (rest[1] === 'rename') await promptWaitlistTitle(ctx, flowNumber)
        else if (rest[1] === 'remove') await showWaitlistRemove(ctx, flowNumber, rest[2])
        else if (rest[1] === 'remove_confirm') {
          await cancelPendingBatchEntry(flowNumber, rest[2], ctx.from!.id)
          await showWaitlistBatch(ctx, flowNumber)
        }
        else await showWaitlistBatch(ctx, flowNumber)
        break
      }
      case 'wt': {
        const teamId = rest[0]
        const flowNumber = Number(rest[1])
        const entries = await getPendingBatch(flowNumber)
        const request = entries.find((entry: any) => entry.teamId === teamId)
        await showTeamCard(ctx, teamId, {
          label: `‹ К заявкам №${flowNumber}`,
          callback: apCb('wait', flowNumber),
          requestId: request?.id,
        })
        break
      }
      case 'stream_prices':
        if (rest[0] === 'connectionUsd' || rest[0] === 'renewalUsd')
          await promptEditStreamField(ctx, 0, rest[0])
        else await showDefaultPrices(ctx)
        break
      case 'stream': {
        const flowNumber = Number(rest[0])
        const action = rest[1]
        if (!action) {
          await showStreamCard(ctx, flowNumber)
        } else if (action === 'edit') {
          await promptEditStreamField(ctx, flowNumber, rest[2])
        } else if (action === 'date') {
          await promptSetStreamDate(ctx, flowNumber)
        } else if (action === 'toggle') {
          const s = await ap.adminGetStream(flowNumber)
          await ap.adminUpdateStream(flowNumber, {
            status: s?.status === 'active' ? 'closed' : 'active',
          })
          await showStreamCard(ctx, flowNumber)
        } else if (action === 'teams') {
          await showStreamTeamsMenu(ctx, flowNumber)
        } else if (action === 'addteam') {
          await promptAddTeamToStream(ctx, flowNumber)
        } else if (action === 'addteam_pick') {
          await ap.adminAddTeamToStream(rest[2], flowNumber, ctx.from?.id, await hasAdminPermission(ctx.from!.id, 'streams.edit') ? undefined : null)
          await showStreamTeamsMenu(ctx, flowNumber)
        } else if (action === 'team' || action === 'rmteam') {
          await showTeamCard(ctx, rest[2], {
            label: `‹ К командам потока #${flowNumber}`,
            callback: apCb('stream', flowNumber, 'teams'),
          })
        } else if (action === 'delete') {
          await showDeleteStreamConfirm(ctx, flowNumber)
        } else if (action === 'delete_confirm') {
          await ap.adminDeleteStream(flowNumber)
          await showStreamsList(ctx)
        }
        break
      }
    }
  } catch (err: any) {
    console.error('Admin panel error:', err)
    await ctx.answerCallbackQuery({ text: '❌ ' + (err.message || 'Ошибка') }).catch(() => {})
    return true
  }

  await ctx.answerCallbackQuery().catch(() => {})
  return true
}

// ==================== ДИСПЕТЧЕР ТЕКСТА ====================

/** Вызывать в bot.on('message:text', ...) до остальной логики — см. WIRING.md. */
export async function handleAdminPanelText(ctx: Context): Promise<boolean> {
  const session = getSession(ctx)
  const input: ApInput | undefined = session?.adminPanelInput
  if (!input) return false
  if (!ctx.from || !(await hasAdminAccess(ctx.from.id))) return false

  const permission = input.mode === 'stream_field' && (input.field === 'connectionUsd' || input.field === 'renewalUsd')
    ? 'subscriptions.edit' : inputPermission(input.mode)
  if (permission && !(await hasAdminPermission(ctx.from.id, permission))) {
    session.adminPanelInput = undefined
    await ctx.reply('⛔ Недостаточно прав для выполнения этого действия.')
    return true
  }

  const text = ctx.message?.text?.trim()
  if (text === undefined) return false

  session.adminPanelInput = undefined
  ctx = adminInputContext(ctx, input)
  if ((ctx as any).adminInputTarget || input.mode === 'waitlist_stream_new' || input.mode === 'edit_product_price' || input.mode === 'renewal_date') await ctx.deleteMessage().catch(() => {})

  try {
    switch (input.mode) {
      case 'renewal_date': {
        const match = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/)
        if (!match) throw new Error('Введи дату в формате ДД.ММ.ГГГГ')
        const date = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]), 12)
        if (date.getFullYear() !== Number(match[3]) || date.getMonth() !== Number(match[2]) - 1 || date.getDate() !== Number(match[1])) throw new Error('Такой даты нет')
        const campaign = await getRenewalCampaign(input.campaignId!)
        if (!campaign || date <= campaign.cycleEndsAt || date <= new Date()) throw new Error('Новая дата должна быть позже прежней даты потока и сегодняшнего дня')
        const kb = new InlineKeyboard()
          .text('✅ Дата верна', apCb('collection', input.campaignId!, 'dateok', date.getTime().toString(36), ...(input.finishRenewal ? ['finish'] : []))).row()
          .text('✏️ Ввести заново', apCb('collection', input.campaignId!, input.finishRenewal ? 'finish' : 'date')).row()
          .text('‹ Отмена', apCb('collection', input.campaignId!))
        await render(ctx, `Поток №${campaign.flowNumber}\nДата продления: ${date.toLocaleDateString('ru-RU')}\n${input.finishRenewal ? 'После подтверждения сбор завершится. Дата потока и оплаченных команд изменится; неоплаченные сохранят прежнюю дату.' : campaign.status === 'completed' ? 'Дата потока и оплаченных команд изменится на эту.' : 'Дата сохранится как плановая. Текущая дата потока пока не изменится.'}`, kb, false)
        break
      }
      case 'edit_product_price': {
        const presenter = isDollarPrice(input.product!)
        const amount = presenter ? parseStreamPrice(text) : validatePriceRub(text)
        const kb = new InlineKeyboard()
          .text('✅ Всё верно', apCb('sub', input.product!, 'save', amount)).row()
          .text('✏️ Изменить', apCb('sub', input.product!, 'price')).row()
          .text('‹ Отмена', apCb('sub', input.product!, 'edit'))
        await render(ctx, `${productName(input.product!)}\n\nНовая цена: ${presenter ? amount + ' $' : formatPricePair(amount)}\n\nВсё верно?`, kb, false)
        break
      }
      case 'search_user':
        await runUserSearch(ctx, text)
        break

      case 'search_team':
        await runTeamSearch(ctx, text)
        break

      case 'request_batch_title':
        await requireAdminPermission(ctx.from.id, 'requests.edit')
        await ap.adminRenameRequestBatch(input.flowNumber!, text, ctx.from.id)
        await confirmAdminInput(ctx, '✅ Название обновлено')
        await showWaitlistBatch(replyOnlyCtx(ctx), input.flowNumber!)
        break

      case 'admin_access_id': {
        await requireAdminPermission(ctx.from.id, 'admins.manage')
        const telegramId = Number(text)
        if (!Number.isSafeInteger(telegramId) || telegramId <= 0) throw new Error('Telegram ID должен быть положительным числом')
        const role = input.draft?.role as AdminRole
        if (!ADMIN_ROLE_META[role]) throw new Error('Выбранная роль не найдена. Начните добавление заново.')
        await showAddAdminConfirm(replyOnlyCtx(ctx), telegramId, role)
        break
      }

      case 'edit_user_field':
        await ap.adminUpdateUserField(input.telegramId!, input.field as any, text, ctx.from?.id)
        await confirmAdminInput(ctx, '✅ Обновлено')
        await showUserCard(replyOnlyCtx(ctx), input.telegramId!)
        break

      case 'create_team_name': {
        const telegramId = input.telegramId
        const targetMessage =
          input.sourceChatId !== undefined && input.sourceMessageId !== undefined
            ? { chatId: input.sourceChatId, messageId: input.sourceMessageId }
            : undefined

        if (!telegramId || !Number.isSafeInteger(telegramId)) {
          await ctx.reply('❌ Пользователь не найден')
          break
        }

        try {
          const name = validateTeamName(text)
          await createAdminTeam(ctx, telegramId, name)

          if (isSupportTopic(ctx)) {
            await ctx.react('👍').catch(() => {})
            await ctx.deleteMessage().catch(() => {})
          }

          await showUserCard(ctx, telegramId, {
            targetMessage,
            replaceOnFailure: true,
          })
        } catch (error) {
          if (error instanceof TeamNameValidationError) {
            session.adminPanelInput = input
            await showAdminActionError(ctx, error.message)
            return true
          }

          if (error instanceof TeamOwnerNotFoundError) {
            try {
              await showUserCard(ctx, telegramId, {
                targetMessage,
                replaceOnFailure: true,
              })
            } catch (renderError) {
              logAdminTeamCreationError(ctx, telegramId, renderError)
              await showAdminActionError(ctx, 'Пользователь не найден.')
            }
            break
          }

          logAdminTeamCreationError(ctx, telegramId, error)
          await showAdminActionError(ctx, 'Не удалось создать команду. Попробуйте ещё раз.')
        }
        break
      }

      case 'add_user_to_team': {
        const teams = await ap.adminSearchTeams(text)
        if (teams.length === 0) {
          await ctx.reply('Команда не найдена, попробуй другой запрос.')
          session.adminPanelInput = input // остаёмся в режиме ввода
          return true
        }
        const kb = new InlineKeyboard()
        for (const t of teams) {
          kb.text(t.name, apCb('u', input.telegramId!, 'addteam_pick', t._id.toString())).row()
        }
        await ctx.reply('Выбери команду:', { reply_markup: kb })
        break
      }

      case 'edit_team_name':
        await ap.adminUpdateTeamName(input.teamId!, text, ctx.from?.id)
        await confirmAdminInput(ctx, '✅ Название обновлено')
        await showTeamCard(replyOnlyCtx(ctx), input.teamId!)
        break

      case 'transfer_ownership': {
        const newOwnerId = Number(text)
        if (!Number.isFinite(newOwnerId)) throw new Error('ID должен быть числом')
        await ap.adminTransferOwnership(input.teamId!, newOwnerId, ctx.from?.id)
        await confirmAdminInput(ctx, '✅ Права администратора переданы')
        await showTeamCard(replyOnlyCtx(ctx), input.teamId!)
        break
      }

      case 'add_team_member': {
        const telegramId = Number(text)
        if (!Number.isFinite(telegramId)) throw new Error('ID должен быть числом')
        await ap.adminAddTeamMember(input.teamId!, telegramId, ctx.from?.id)
        await confirmAdminInput(ctx, '✅ Участник добавлен')
        await showTeamCard(replyOnlyCtx(ctx), input.teamId!)
        break
      }

      case 'set_team_sub_date': {
        if (input.product === 'propresenter') {
          throw new Error('Дата ProPresenter меняется только в разделе потоков')
        }
        const date = ap.parseDateInput(text)
        await ap.adminSetTeamSubExpiry(input.teamId!, input.product!, date, ctx.from?.id)
        await confirmAdminInput(ctx, '✅ Дата обновлена')
        await showTeamProductCard(replyOnlyCtx(ctx), input.teamId!, input.product!)
        break
      }

      case 'assign_team_stream': {
        try {
          const flowNumber = parseFlowNumberInput(text)
          await ap.adminAddTeamToStream(input.teamId!, flowNumber, ctx.from?.id)
          await confirmAdminInput(ctx, `✅ Назначен поток №${flowNumber}`)
          await showTeamProductCard(replyOnlyCtx(ctx), input.teamId!, 'propresenter')
        } catch (error) {
          session.adminPanelInput = input
          throw error
        }
        break
      }

      case 'stream_field':
        if (input.field === 'connectionUsd' || input.field === 'renewalUsd') {
          const price = parseStreamPrice(text)
          if (input.flowNumber) {
            if (!await ap.adminUpdateStream(input.flowNumber, { [input.field]: price })) throw new Error('Поток не найден')
            await showStreamCard(replyOnlyCtx(ctx), input.flowNumber)
          } else {
            await setDefaultStreamPrice(input.field, price)
            await showDefaultPrices(replyOnlyCtx(ctx))
          }
          break
        }
        if (!['email','password','chatLink','capacity'].includes(input.field!)) throw new Error('Поле недоступно')
        if (input.field === 'capacity' && (!Number.isInteger(Number(text)) || Number(text) < 1 || Number(text) > 20)) throw new Error('Укажи от 1 до 20 мест')
        await ap.adminUpdateStream(input.flowNumber!, {
          [input.field!]: input.field === 'capacity' ? Number(text) : text,
        } as any)
        await confirmAdminInput(ctx, '✅ Обновлено')
        await showStreamCard(replyOnlyCtx(ctx), input.flowNumber!)
        break

      case 'stream_date': {
        const date = ap.parseDateInput(text)
        await ap.adminSetStreamExpiry(input.flowNumber!, date, ctx.from?.id)
        await confirmAdminInput(ctx, '✅ Дата обновлена')
        await showStreamCard(replyOnlyCtx(ctx), input.flowNumber!)
        break
      }

      case 'add_team_to_stream': {
        const teams = await ap.adminSearchTeams(text)
        if (teams.length === 0) {
          await ctx.reply('Команда не найдена, попробуй другой запрос.')
          session.adminPanelInput = input
          return true
        }
        const kb = new InlineKeyboard()
        for (const t of teams) {
          kb.text(t.name, apCb('stream', input.flowNumber!, 'addteam_pick', t._id.toString())).row()
        }
        await ctx.reply('Выбери команду:', { reply_markup: kb })
        break
      }

      case 'stream_new':
        await handleStreamCreationStep(ctx, input, text)
        break

      case 'waitlist_stream_new':
        await handleWaitlistStreamCreationStep(ctx, input, text)
        break

      default:
        return false
    }
  } catch (err: any) {
    if (input.mode === 'waitlist_stream_new' || input.mode === 'edit_product_price' || input.mode === 'renewal_date') session.adminPanelInput = input
    await ctx.reply('❌ ' + (err.message || 'Ошибка'))
  }

  return true
}

async function handleWaitlistStreamCreationStep(ctx: Context, input: ApInput, text: string) {
  const session = getSession(ctx)
  const draft = input.draft || {}
  const next = async (step: string, prompt: string) => {
    session.adminPanelInput = { ...input, step, draft } as ApInput
    await ctx.reply(prompt)
  }
  const editing = Boolean(draft.expiresAt)

  if (input.step === 'email') {
    if (!text) throw new Error('Логин не может быть пустым')
    draft.email = text
    if (editing) { await showWaitlistStreamPreview(replyOnlyCtx(ctx), input.flowNumber!, draft); return }
    await next('password', 'Введи пароль:')
    return
  }
  if (input.step === 'password') {
    if (!text) throw new Error('Пароль не может быть пустым')
    draft.password = text
    if (editing) { await showWaitlistStreamPreview(replyOnlyCtx(ctx), input.flowNumber!, draft); return }
    await next('chatLink', 'Введи ссылку на чат потока (или "-", если ссылки пока нет):')
    return
  }
  if (input.step === 'chatLink') {
    draft.chatLink = text === '-' ? '' : text
    if (editing) { await showWaitlistStreamPreview(replyOnlyCtx(ctx), input.flowNumber!, draft); return }
    await next('expiresAt', 'Введи дату окончания в формате ДД.ММ.ГГГГ:')
    return
  }
  if (input.step === 'expiresAt') {
    const expiresAt = ap.parseDateInput(text)
    if (!expiresAt) throw new Error('Нужна дата в формате ДД.ММ.ГГГГ')
    draft.expiresAt = expiresAt
    await showWaitlistStreamPreview(replyOnlyCtx(ctx), input.flowNumber!, draft)
  }
}

async function handleStreamCreationStep(ctx: Context, input: ApInput, text: string) {
  const session = getSession(ctx)
  const draft = input.draft || {}

  if (input.step === 'email') {
    draft.email = text
    session.adminPanelInput = { mode: 'stream_new', step: 'password', draft } as ApInput
    await ctx.reply('Введи пароль:')
    return
  }
  if (input.step === 'password') {
    draft.password = text
    session.adminPanelInput = { mode: 'stream_new', step: 'chatLink', draft } as ApInput
    await ctx.reply('Введи ссылку на чат потока (или "-" чтобы пропустить):')
    return
  }
  if (input.step === 'chatLink') {
    draft.chatLink = text === '-' ? '' : text
    session.adminPanelInput = { mode: 'stream_new', step: 'capacity', draft } as ApInput
    await ctx.reply('Введи вместимость (число, или "-" для значения по умолчанию 20):')
    return
  }
  if (input.step === 'capacity') {
    draft.capacity = text === '-' ? 20 : Number(text)
    if (!Number.isInteger(draft.capacity) || draft.capacity < 1 || draft.capacity > 20) throw new Error('Укажи от 1 до 20 мест')
    const stream = await ap.adminCreateStream({
      email: String(draft.email),
      password: String(draft.password),
      chatLink: draft.chatLink ? String(draft.chatLink) : '',
      capacity: draft.capacity,
      adminTelegramId: ctx.from?.id,
    })
    await ctx.reply(`✅ Поток создан: #${stream.flowNumber}`)
    await showStreamCard(replyOnlyCtx(ctx), stream.flowNumber)
  }
}

/**
 * Экраны написаны в расчёте на editMessageText (когда вызваны из callback).
 * После текстового ввода callbackQuery нет — подменяем editMessageText на reply.
 */
function replyOnlyCtx(ctx: Context): Context {
  const proxy = Object.create(ctx)
  proxy.editMessageText = async (text: string, opts: any) => {
    const session = getSession(ctx)
    const panelMessageId = session?.supportPanelMessageId

    if (ctx.chat?.id === SUPPORT_GROUP_ID && panelMessageId) {
      try {
        return await ctx.api.editMessageText(ctx.chat.id, panelMessageId, text, opts)
      } catch {
        session.supportPanelMessageId = undefined
      }
    }

    const sent = await ctx.reply(text, opts)
    if (ctx.chat?.id === SUPPORT_GROUP_ID && session) {
      session.supportPanelMessageId = sent.message_id
    }
    return sent
  }
  return proxy
}
