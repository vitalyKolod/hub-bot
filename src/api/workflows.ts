import { apCb, TEAM_PRODUCT_IDS } from '../constants/admin-panel.js'
import { randomUUID } from 'node:crypto'
import type { ServerResponse } from 'node:http'
import { Api, InputFile } from 'grammy'
import type { TelegramWebAppUser } from './auth/telegramWebAppAuth.js'
import { CartModel } from '../models/Cart.js'
import { getProduct } from '../config/products.js'
import { getAdminAccess, type AdminPermission } from '../services/adminAccess.service.js'
import { parseStreamPrice, refreshProductPrices, validatePriceRub } from '../services/productPrice.service.js'
import { checkRecipient, checkSeatPayment } from './teamInvitations.js'
import { WebError, requireTeam } from './client.js'
import { packCb, parseCb } from '../core/callback.js'
import type { UiState } from '../state/ui.js'
import type { SessionData } from '../types/context.js'

const adminEntries: Record<string, [AdminPermission, string]> = {
  users: ['users.view', 'ap:ul:0'],
  teams: ['teams.view', 'ap:tl:0'],
  subscriptions: ['subscriptions.view', 'ap:subs'],
  streams: ['streams.view', 'ap:streams_home'],
  requests: ['requests.view', 'ap:wait'],
  admins: ['admins.view', 'ap:admins'],
  lessons: ['tutorials.view', 'ap:tuts'],
  yandex: ['yandex.manage', 'y360:admin'],
  broadcast: ['broadcasts.send', 'admin:broadcast'],
}
const simple = ['tutorials', 'faq_hub', 'legal', 'about_payment', 'yandex360']
type Entry = { entry: string; teamId?: string; product?: string }
type Step = {
  text: string
  notice?: string
  pagination?: { page: number; total: number }
  buttons: { text: string; callback_data?: string; url?: string; permission?: AdminPermission; additionalPermission?: AdminPermission }[]
  media?: { type: string; id: string }
  spoilers?: { offset: number; length: number }[]
}
export type Workflow = {
  uid: number
  start: Entry
  ui: UiState
  session: SessionData & {
    adminPanelInput?: unknown
    tutorialAdminInput?: { kind: string }
    y360Input?: unknown
  }
  recipient?: Awaited<ReturnType<typeof checkRecipient>>
  checkout?: string
  step: Step
  expires: number
  token: string
}
export type FlowInput = { callback?: string; text?: string; message?: object }
type Runner = (telegram: Api, user: TelegramWebAppUser, flow: Workflow, input: FlowInput) => Promise<Step>
// Keep independent CRM tabs without allowing concurrent checkout or broadcast sessions.
const flows = new Map<number, Workflow>()
const cardFlows = new Map<number, Workflow[]>()
const maxCards = 8

function findFlow(uid: number, token: unknown) {
  const current = flows.get(uid)
  return current && current.token === token ? current : cardFlows.get(uid)?.find(f => f.token === token)
}

function forgetFlow(flow: Workflow) {
  if (flows.get(flow.uid) === flow) flows.delete(flow.uid)
  const cards = cardFlows.get(flow.uid)
  if (cards?.includes(flow)) {
    cards.splice(cards.indexOf(flow), 1)
    if (!cards.length) cardFlows.delete(flow.uid)
  }
}

function rememberFlow(flow: Workflow) {
  if (['userCard', 'teamCard', 'admins'].includes(flow.start.entry)) {
    const cards = cardFlows.get(flow.uid) ?? []
    cards.push(flow)
    if (cards.length > maxCards) cards.shift()
    cardFlows.set(flow.uid, cards)
  } else flows.set(flow.uid, flow)
}

const busy = new Set<number>()
const ttl = 15 * 60 * 1000
setInterval(() => {
  for (const [id, cards] of cardFlows) {
    const live = cards.filter(f => f.expires >= Date.now())
    if (live.length) cardFlows.set(id, live)
    else cardFlows.delete(id)
  }
  for (const [id, f] of flows) if (f.expires < Date.now()) flows.delete(id)
}, 60_000).unref()

async function entryCallback(uid: number, { entry, teamId, product }: Entry) {
  if (entry === 'userCard' || entry === 'teamCard') {
    const person = entry === 'userCard'
    if (!teamId || !(person ? /^[1-9]\d{0,14}$/ : /^[a-f0-9]{24}$/).test(teamId))
      throw new WebError('Проверь идентификатор')
    const access = await getAdminAccess(uid)
    if (!access?.permissions.includes(person ? 'users.view' : 'teams.view'))
      throw new WebError('Недостаточно прав', 403)
    if (!person && product) {
      if (!(TEAM_PRODUCT_IDS as readonly string[]).includes(product)) throw new WebError('Неизвестный продукт')
      if (!access.permissions.includes('teams.edit')) throw new WebError('Недостаточно прав', 403)
      return 'ap:t:' + teamId + ':' + product
    }
    return (person ? 'ap:u:' : 'ap:t:') + teamId
  }
  if (simple.includes(entry)) return packCb({ a: 'open', s: entry })
  if (Object.hasOwn(adminEntries, entry)) {
    const [permission, data] = adminEntries[entry]
    const access = await getAdminAccess(uid)
    if (!access?.permissions.includes(permission)) throw new WebError('Недостаточно прав', 403)
    return data
  }
  if (!teamId || typeof teamId !== 'string') throw new WebError('Выбери команду')
  await requireTeam(teamId, uid, entry !== 'team_propresenter')
  if (['team_propresenter', 'propresenter', 'add_volunteer'].includes(entry))
    return packCb({ a: 'open', s: entry, p: teamId })
  if (entry === 'checkout') return packCb({ a: 'checkout_cart', p: teamId })
  if (entry === 'renew') return packCb({ a: 'pay_product', p: 'propresenter:' + teamId })
  if (entry === 'pay' && typeof product === 'string' && getProduct(product)?.cartable)
    return packCb({ a: 'pay_product', p: product + ':' + teamId })
  throw new WebError('Раздел недоступен')
}

function inputMode({ session: s }: Workflow) {
  if (s.waitingForReceipt) return 'receipt'
  if (s.tutorialAdminInput?.kind === 'lesson-content') return 'media'
  if (s.adminMode === 'waiting_broadcast') return 'broadcast'
  if (
    s.adminPanelInput ||
    s.tutorialAdminInput ||
    s.y360Input ||
    s.deviceDraft ||
    s.propWaitlistDraft?.step === 'count'
  )
    return 'text'
  return null
}
export function uploadedFile(value: unknown) {
  if (
    !value ||
    typeof value !== 'object' ||
    !('data' in value) ||
    typeof value.data !== 'string' ||
    !('name' in value) ||
    typeof value.name !== 'string'
  )
    throw new WebError('Выбери файл')
  const bytes = Buffer.from(value.data, 'base64')
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) throw new WebError('Максимальный размер файла 8 МБ')
  return new InputFile(bytes, value.name.replace(/[^\p{L}\d ._-]/gu, '_').slice(-100))
}

async function nextInput(api: Api, flow: Workflow, body: Record<string, unknown>): Promise<FlowInput> {
  if (typeof body.action === 'number' && Number.isInteger(body.action)) {
    const callback = flow.step.buttons[body.action]?.callback_data
    if (!callback) throw new WebError('Выбери доступное действие')
    if (callback.startsWith('admin:broadcast') && flow.start.entry !== 'broadcast')
      throw new WebError('Открой раздел рассылок', 403)
    if (!callback.includes('a=paid')) flow.session.waitingForReceipt = false
    return { callback }
  }
  const picker = flow.ui.picker
  if (picker?.kind === 'team' && typeof body.selection === 'string' && /^[a-f0-9]{24}$/.test(body.selection))
    return { callback: apCb('u', picker.telegramId, 'addteam_pick', body.selection) }
  if (picker?.kind === 'yandex' && typeof body.selection === 'number' && Number.isSafeInteger(body.selection) && body.selection > 0)
    return { callback: 'y360:assign:' + body.selection + ':' + picker.streamId }
  const mode = inputMode(flow)
  if (!mode) throw new WebError('На этом шаге ввод недоступен')
  if (mode === 'broadcast') {
    const draft = flow.session.broadcastDraft
    if (!draft || flow.start.entry !== 'broadcast') throw new WebError('Открой рассылку заново')
    const caption = typeof body.text === 'string' ? body.text.trim() : ''
    const files: unknown[] = Array.isArray(body.files) ? body.files : body.file ? [body.file] : []
    if (files.length > 10 || draft.messageIds.length + Math.max(1, files.length) > 100)
      throw new WebError('До 10 файлов в альбоме и до 100 сообщений в черновике')
    if (!files.length) {
      if (!caption || caption.length > 4000)
        throw new WebError('Введи текст до 4000 символов или выбери файл')
      return { message: await api.sendMessage(flow.uid, caption) }
    }
    if (caption.length > 1024) throw new WebError('Подпись может содержать до 1024 символов')
    const media = files.map((item, index) => {
      const file = uploadedFile(item)
      const mime = item && typeof item === 'object' && 'mime' in item ? String(item.mime) : ''
      const type =
        mime === 'video/mp4'
          ? ('video' as const)
          : /^image\/(jpeg|png|webp)$/.test(mime)
            ? ('photo' as const)
            : ('document' as const)
      return { type, media: file, caption: index === 0 ? caption : undefined }
    })
    if (media.length === 1) {
      const { type, media: file } = media[0]
      const message =
        type === 'video'
          ? await api.sendVideo(flow.uid, file, { caption })
          : type === 'photo'
            ? await api.sendPhoto(flow.uid, file, { caption })
            : await api.sendDocument(flow.uid, file, { caption })
      return { message }
    }
    const album = media.map(({ type, ...file }) => {
      if (type === 'document')
        throw new WebError('Для альбома выбери фото или MP4. Документ добавь отдельным сообщением.')
      return { type, ...file }
    })
    const messages = await api.sendMediaGroup(flow.uid, album)
    // Telegram has already assembled this album. Feed its final message to the
    // normal draft controls without waiting for more Telegram updates.
    const last = messages.pop()
    if (!last) throw new WebError('Не удалось создать альбом')
    draft.messageIds.push(...messages.map((m) => m.message_id))
    return { message: { ...last, media_group_id: undefined } }
  }
  if (body.file && mode !== 'text') {
    const file = uploadedFile(body.file)
    // Telegram assigns the file id. Never accept a file id or a message id from a browser.
    const message =
      mode === 'receipt'
        ? await api.sendDocument(flow.uid, file)
        : body.video === true
          ? await api.sendVideo(flow.uid, file)
          : await api.sendPhoto(flow.uid, file)
    return { message }
  }
  if (mode !== 'text' || typeof body.text !== 'string' || !body.text.trim() || body.text.length > 4000)
    throw new WebError('Проверь данные')
  return { text: body.text.trim() }
}

async function cartSignature(flow: Workflow) {
  const cart = await CartModel.findOne({ teamId: flow.start.teamId })
  return JSON.stringify(
    cart?.items
      .filter((i) => i.status === 'pending')
      .map((i) => [i._id, i.product, getProduct(i.product)?.priceRub, getProduct(i.product)?.priceUsd]) || [],
  )
}

export function checkBotEnvironment() {
  const keys = ['BOT_TOKEN', 'ADMIN_ID', 'PAYMENT_CARD', 'PAYMENT_SBP', 'PAYMENT_RECEIVER_NAME']
  if (keys.some((key) => !process.env[key])) throw new WebError('Сценарии бота не настроены на сервере', 503)
}

function serializeStreams({ proStreams }: UiState, buttons: Step['buttons']) {
  if (!proStreams) return
  const indices = new Map(buttons.map((button, index) => [button.callback_data, index]))
  return {
    rows: proStreams.map(stream => ({
      ...stream, index: indices.get(apCb('stream', stream.number)) ?? -1,
    })),
    prices: indices.get(apCb('stream_prices')) ?? -1,
    collections: indices.get(apCb('collections', 0)) ?? -1,
    create: indices.get(apCb('stream_new')) ?? -1,
  }
}

function serializeYandex({ yandex }: UiState, buttons: Step['buttons']) {
  if (yandex?.view !== 'list') return yandex
  const indices = new Map(buttons.map((button, index) => [button.callback_data, index]))
  return {
    ...yandex,
    streams: yandex.streams.map(({ callback, ...stream }) => ({ ...stream, index: indices.get(callback) })),
  }
}

function serializeAccess(ui: UiState, buttons: Step['buttons']) {
  return {
    rolePicker: ui.rolePicker,
    accessGroups: ui.accessGroups?.map(group => ({
      label: group.label,
      options: group.options.map(({ callback, ...option }) => ({
        ...option, index: callback ? buttons.findIndex(b => b.callback_data === callback) : -1,
      })),
    })),
  }
}

function serializeFields(flow: Workflow, buttons: Step['buttons']) {
  const fields = flow.ui.fields
  if (!fields) return
  return {
    ...fields,
    rows: fields.rows.map(({ callback, ...row }) => ({
      ...row, index: callback ? buttons.findIndex(b => b.callback_data === callback) : -1,
    })),
  }
}

function streamAction(callback: string) {
  if (callback.startsWith('dv:admin:')) return 'devices'
  if (callback.startsWith('dv:aa:')) return 'addDevice'
  if (callback.startsWith('dv:ad:')) return 'device'
  if (callback.startsWith('pr:a:preview:')) return 'renew'
  if (callback.startsWith('ap:collection:')) return 'collection'
  return callback.match(/^ap:stream:\d+:(teams|toggle|addteam|delete)$/)?.[1]
}

export async function webFlow(api: Api, user: TelegramWebAppUser, body: Record<string, unknown>) {
  const uid = user.id
  if (!body || typeof body !== 'object') throw new WebError('Некорректный запрос')
  if (busy.has(uid)) throw new WebError('Дождись завершения действия', 409)
  busy.add(uid)
  try {
    await refreshProductPrices()
    let flow = findFlow(uid, body.token),
      input: FlowInput
    if (typeof body.entry === 'string') {
      const start = {
        entry: body.entry,
        teamId: typeof body.teamId === 'string' ? body.teamId : undefined,
        product: typeof body.product === 'string' ? body.product : undefined,
      }
      input = { callback: await entryCallback(uid, start) }
      flow = {
        uid,
        start,
        token: '',
        expires: 0,
        session: { payment: null, isExtension: false },
        ui: { userId: uid, current: 'main', stack: [] },
        step: { text: '', buttons: [] },
      }
      if (start.entry === 'checkout') flow.checkout = await cartSignature(flow)
    } else {
      if (!flow || flow.token !== body.token || flow.expires < Date.now())
        throw new WebError('Этот шаг устарел. Открой раздел заново.', 409)
      await entryCallback(uid, flow.start)
      if (flow.checkout && flow.checkout !== (await cartSignature(flow)))
        throw new WebError('Состав или стоимость корзины изменились. Открой заказ заново.', 409)
      if (flow.session.payment?.product === 'add_member') {
        const callback = typeof body.action === 'number' ? flow.step.buttons[body.action]?.callback_data : undefined
        const selecting = needsRecipient(callback)
        if (selecting || (callback && paymentOption(callback) === 'paid') || (!callback && inputMode(flow) === 'receipt')) {
          const team = await requireTeam(flow.session.payment.teamId!, uid, true)
          if (flow.session.payment.inviteLater) {
            await checkSeatPayment(team.id)
            delete flow.recipient
            delete flow.session.webInviteRecipient
          } else {
            flow.recipient = await checkRecipient(team, selecting ? body.recipient : flow.session.webInviteRecipient, true)
            flow.session.webInviteRecipient = flow.recipient.telegramId
          }
        } else if (inputMode(flow) !== 'receipt') {
          delete flow.recipient
          delete flow.session.webInviteRecipient
        }
      }
      input = await nextInput(api, flow, body)
    }
    // Only the current server-issued edit button can submit an inline value.
    const field = input.callback && flow.ui.fields?.rows.find(r => r.callback === input.callback)
    const stream = flow.ui.proStream
    if (stream && input.callback === apCb('stream', stream.number, 'toggle')) {
      const access = await getAdminAccess(uid)
      if (stream.view !== 'card' || !access?.permissions.includes('streams.edit'))
        throw new WebError('Недостаточно прав', 403)
      if (body.active !== !stream.active) throw new WebError('Подтверди изменение статуса')
      const { adminUpdateStream } = await import('../services/adminPanel.service.js')
      // Apply the confirmed state, even if another admin has already changed it.
      if (!await adminUpdateStream(stream.number, { status: body.active ? 'active' : 'closed' }))
        throw new WebError('Поток не найден', 404)
      input = { callback: apCb('stream', stream.number) }
    } else if (stream && input.callback === apCb('stream', stream.number, 'addteam')) {
      const access = await getAdminAccess(uid)
      if (stream.view !== 'teams' || !access?.permissions.includes('streams.assign'))
        throw new WebError('Недостаточно прав', 403)
      if (typeof body.teamId !== 'string' || !/^[a-f0-9]{24}$/.test(body.teamId))
        throw new WebError('Выбери команду')
      const previous = body.previousFlow ?? null
      if (previous !== null && (typeof previous !== 'number' || !Number.isSafeInteger(previous)))
        throw new WebError('Проверь исходный поток')
      if (previous !== null && !access.permissions.includes('streams.edit')) throw new WebError('Перенос доступен с роли Админ+', 403)
      const { adminAddTeamToStream, StreamAssignmentError } = await import('../services/adminPanel.service.js')
      try {
        await adminAddTeamToStream(body.teamId, stream.number, uid, previous)
      } catch (error) {
        if (error instanceof StreamAssignmentError) throw new WebError(error.message, 409)
        throw error
      }
      input = { callback: apCb('stream', stream.number, 'teams') }
    } else if (input.callback?.match(/^ap:t:[a-f0-9]{24}:owner$/)) {
      const card = flow.ui.card
      const access = await getAdminAccess(uid)
      if (card?.kind !== 'team' || input.callback !== 'ap:t:' + card.id + ':owner' ||
        !access?.permissions.includes('teams.edit')) throw new WebError('Недостаточно прав', 403)
      const target = card.members.find(m => m.canOwn && String(m.id) === body.value)
      if (!target) throw new WebError('Выбери одного действующего участника команды')
      const { adminTransferOwnership } = await import('../services/adminPanel.service.js')
      const team = await adminTransferOwnership(card.id, target.id, uid, { expectedOwnerId: card.owner.id })
      if (!team) throw new WebError('Состав или администратор команды изменились. Открой команду заново.', 409)
      input = { callback: 'ap:t:' + card.id }
    } else if (field && !field.menu && body.value !== undefined) {
      if (typeof body.value !== 'string' || !body.value.trim() || body.value.length > 4000)
        throw new WebError('Проверь значение поля')
      if (/:(connectionUsd|renewalUsd)$/.test(input.callback || '')) {
        try { parseStreamPrice(body.value) } catch { throw new WebError('Введи цену в долларах больше нуля, например 40 или 40,50') }
      }
      const product = flow.ui.fields?.product
      if (product && input.callback === apCb('sub', product, 'price')) {
        // The inline checkmark confirms the amount. Use the same permission-checked save action as Telegram.
        try {
          input = { callback: apCb('sub', product, 'save', validatePriceRub(body.value)) }
        } catch {
          throw new WebError('Введи целую сумму больше нуля')
        }
      }
    } else if (body.value !== undefined) {
      const match = input.callback?.match(/^ap:(?:u:([1-9]\d*):edit:(fio|city|church)|t:([a-f0-9]{24}):edit:name)$/)
      if (!match || !flow.ui.card || body.entry !== undefined) throw new WebError('Поле недоступно', 403)
      const value = typeof body.value === 'string' ? body.value.trim() : ''
      if (!value || value.length > 150 || /[\r\n]/.test(value)) throw new WebError('Введи от 1 до 150 символов')
      const access = await getAdminAccess(uid)
      if (!access?.permissions.includes(match[1] ? 'users.edit' : 'teams.edit'))
        throw new WebError('Недостаточно прав', 403)
      const admin = await import('../services/adminPanel.service.js')
      if (match[1]) await admin.adminUpdateUserField(Number(match[1]), match[2] as 'fio' | 'city' | 'church', value, uid)
      else await admin.adminUpdateTeamName(match[3], value, uid)
      input = { callback: match[1] ? 'ap:u:' + match[1] : 'ap:t:' + match[3] }
    }
    forgetFlow(flow)
    delete flow.ui.userDeleted
    delete flow.ui.deleteUser
    delete flow.ui.card
    delete flow.ui.rolePicker
    delete flow.ui.accessGroups
    delete flow.ui.fields
    delete flow.ui.subscriptionTeams
    delete flow.ui.streamRows
    delete flow.ui.picker
    delete flow.ui.teamCreator
    delete flow.ui.renewalGroups
    delete flow.ui.proStream
    delete flow.ui.devicePanel
    delete flow.ui.proStreams
    delete flow.ui.yandex
    // The Telegram runtime is optional for API reads and loads only for interactive flows.
    checkBotEnvironment()
    const adapter: { runStep: Runner } = await import(new URL('../adapters/web.js', import.meta.url).href)
    flow.step = await adapter.runStep(api, user, flow, input)
    if (field && typeof body.value === 'string' && inputMode(flow) === 'text') {
      flow.step = await adapter.runStep(api, user, flow, { text: body.value.trim() })
    }
    if (flow.start.entry === 'broadcast') {
      if (input.callback === 'admin:broadcast:cancel' || input.callback === 'admin:broadcast')
        flow.session.adminMode = undefined
      if (inputMode(flow) === 'broadcast')
        flow.step.text = flow.step.text
          .split('\n')[0]
          .replace(
            'Пришли следующее сообщение или альбом для этого же черновика.',
            'Добавь следующее сообщение.',
          )
      if (input.callback === 'admin:broadcast:preview')
        flow.step.text =
          'Предпросмотр отправлен тебе в Telegram. Проверь сообщения перед отправкой.\n' +
          flow.step.text.split('\n').at(-1)
    }
    flow.token = randomUUID()
    flow.expires = Date.now() + ttl
    rememberFlow(flow)
    const { text, buttons, media, spoilers } = flow.step
    const order = flow.ui.order
    const receipt = inputMode(flow) === 'receipt'
    return {
      text,
      card: flow.ui.card,
      userDeleted: flow.ui.userDeleted,
      deleteUser: flow.ui.deleteUser,
      ...serializeAccess(flow.ui, buttons),
      fields: serializeFields(flow, buttons),
      picker: (flow.ui as UiState).picker?.kind,
      teamCreator: flow.ui.teamCreator,
      renewalGroups: flow.ui.renewalGroups,
      devicePanel: flow.ui.devicePanel,
      deviceNotice: flow.ui.devicePanel && flow.step.notice,
      proStream: flow.ui.proStream,
      proStreams: serializeStreams(flow.ui, buttons),
      yandex: serializeYandex(flow.ui, buttons),
      pagination: flow.step.pagination,
      order:
        order && (buttons.length || receipt || flow.ui.receiptSubmitted)
          ? {
              ...order,
              recipient: flow.recipient,
              inviteLater: flow.session.payment?.inviteLater,
              screen: flow.ui.receiptSubmitted ? 'submitted' : receipt ? 'receipt' : flow.ui.current,
              notice: flow.step.notice || (receipt && input.message ? text : undefined),
              bank: flow.session.payment?.rubBank,
              byCard: flow.session.payment?.rubType === 'card',
            }
          : undefined,
      token: flow.token,
      mode: inputMode(flow),
      media: media?.type,
      spoilers,
      buttons: buttons.map(({ text, url, callback_data, permission, additionalPermission }, index) => ({
        pickRecipient: order?.product === 'add_member' && !flow.session.payment?.inviteLater && needsRecipient(callback_data),
        ...(callback_data && { subscriptionTeam: flow.ui.subscriptionTeams?.[callback_data] }),
        ...(callback_data && { streamRow: flow.ui.streamRows?.[callback_data] }),
        ...(flow.ui.proStream?.view === 'devices' && callback_data?.startsWith('dv:ad:') &&
          { subtitle: flow.ui.proStream.names[index] }),
        permission, additionalPermission,
        kind: flow.ui.proStream && callback_data ? streamAction(callback_data)
          : flow.ui.deleteUser && callback_data
          ? callback_data.endsWith(':del:yes') ? 'confirmDelete' : 'cancelDelete'
          : callback_data?.startsWith('y360:') && !flow.ui.card
          ? callback_data.split(':')[1]
          : flow.ui.card && callback_data
          ? callback_data.startsWith('dv:team_devices:') ? 'devices'
            : callback_data.startsWith('y360:user:') ? 'yandex'
            : callback_data.match(/^ap:[ut]:[^:]+:(.+)$/)?.[1] ||
              (/^ap:t:[a-f0-9]{24}$/.test(callback_data) ? 'team' : 'back')
          : order && callback_data ? paymentOption(callback_data) : undefined,
        text,
        index,
        ...(flow?.start.entry === 'admins' && /^ap:admin:[1-9]\d*$/.test(callback_data || '') &&
          { personId: Number(callback_data?.split(':')[2]) }),
        url: url && (/^\/[a-z/]*$/.test(url) || /^(https?:\/\/|tg:\/\/)/i.test(url)) ? url : undefined,
      })),
    }
  } finally {
    busy.delete(uid)
  }
}

function needsRecipient(callback?: string) {
  const cb = callback && parseCb(callback)
  return !!cb && (cb.a === 'rub_bank' || cb.a === 'crypto_selected')
}

function paymentOption(raw: string) {
  const cb = parseCb(raw)
  if (!cb) return
  if (cb.a === 'pay_product' && cb.m === 'later') return 'pay_later'
  if (cb.a === 'paid' || cb.a === 'pay_product' || cb.a === 'back') return cb.a
  if (cb.a === 'open') return cb.s
  if (['rub_type', 'rub_card_type', 'rub_bank', 'crypto_selected'].includes(cb.a)) return cb.m
}

export function workflowMedia(uid: number, token: string) {
  const flow = findFlow(uid, token)
  if (flow && flow.expires > Date.now() && flow.token === token) return flow.step.media?.id
}

// Telegram's download path can omit the extension or disagree with the original receipt.
function receiptContentType(buffer: Buffer) {
  const header = buffer.toString('latin1', 0, 12)
  if (header.startsWith('%PDF-')) return 'application/pdf'
  if (header.startsWith('\xff\xd8\xff')) return 'image/jpeg'
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png'
  if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') return 'image/webp'
  return 'application/octet-stream'
}

function mediaContentType(path: string) {
  const ext = path.split('.').pop()?.toLowerCase() || ''
  return (
    (
      {
        gif: 'image/gif',
        webm: 'video/webm',
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        mp4: 'video/mp4',
        ogg: 'audio/ogg',
        oga: 'audio/ogg',
        mp3: 'audio/mpeg',
        m4a: 'audio/mp4',
        webp: 'image/webp',
        pdf: 'application/pdf',
      } as Record<string, string>
    )[ext] || 'application/octet-stream'
  )
}

export async function streamFile(
  telegram: Api,
  id: string | undefined,
  response: ServerResponse,
  kind: 'media' | 'receipt' | 'avatar' = 'media',
) {
  if (!id) throw new WebError('Файл недоступен', 404)
  const file = await telegram.getFile(id)
  if (!file.file_path) throw new WebError('Файл недоступен', 404)
  const result = await fetch(
    'https://api.telegram.org/file/bot' + telegram.token + '/' + file.file_path,
  ).catch(() => null)
  if (!result?.ok) throw new WebError('Не удалось получить файл', 502)
  const buffer = Buffer.from(await result.arrayBuffer())
  response.writeHead(200, {
    'content-type': kind === 'media' ? mediaContentType(file.file_path) : receiptContentType(buffer),
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  })
  response.end(buffer)
}
