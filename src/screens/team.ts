import { deviceGroups } from './devicePanel.js'
import { webNavigation, type UiState } from '../state/ui.js'
import { ProPresenterWaitlistModel } from '../models/ProPresenterWaitlist.js'
import { renewalRates } from '../services/productPrice.service.js'
import { FormattedString } from '@grammyjs/parse-mode'
import { InlineKeyboard } from 'grammy'
import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'
import { getTeamById } from '../services/team.service.js'
import { getLatestPaymentStatesForTeam } from '../services/payment.service.js'
import { DEVICE_ICON, listFlowDevices } from '../services/proPresenterDevice.service.js'
import { propData } from '../services/teamFlows.js'
import { UserModel } from '../models/User.js'
import { compareSubscriptions, getProduct } from '../config/products.js'
import { createProtectedChatInvite } from '../services/groupJoinAccess.service.js'

const contentProducts = [
  { id: 'procontent', name: 'ProContent', icon: '5251299351375937406' },
  { id: 'cmg', name: 'Church Motion Graphics', icon: '5310127020213043624' },
  { id: 'sunday_screens', name: 'Sunday Screens', icon: '5291749654017381020' },
  { id: 'cgs', name: 'Church Goods Studio', icon: '5190419001703963847' },
  { id: 'storyloops', name: 'Story Loop', icon: '5190877553887323413' },
] as const
const sortedContent = () => [...contentProducts].sort((a, b) => compareSubscriptions(a.id, b.id))
type Subscription = { status?: string; expiresAt?: Date | null; meta?: any } | undefined
type Payment = { operation?: string; status?: string; rejectionReason?: string | null } | undefined

const checking = (payment: Payment) => payment?.status === 'pending' || payment?.status === 'processing'
const renewing = (payment: Payment) => payment?.operation === 'renewal' && checking(payment)
const active = (sub: Subscription) => sub?.status === 'active' && !!sub.expiresAt && new Date(sub.expiresAt).getTime() > Date.now()
const days = (date?: Date | null) => date ? Math.max(0, Math.floor(new Date(date).getTime() / 86_400_000) - Math.floor(Date.now() / 86_400_000)) : 0
const dateText = (date?: Date | null) => date ? new Date(date).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }) : ''
function status(sub: Subscription, payment?: Payment) {
  if (active(sub)) return '✅ Активна'
  if (checking(payment)) return '⏳ На проверке'
  if (payment?.status === 'rejected') return '❌ Оплата отклонена'
  if (sub?.status === 'pending') return '⏳ На проверке'
  if (sub?.status === 'rejected') return '❌ Оплата отклонена'
  if (sub?.status === 'expired' || sub?.status === 'active') return '❌ Подписка закончилась'
  return '❌ Нет'
}
function shouldShowRenewal(sub: Subscription) {
  if (!sub || !['active', 'expired'].includes(sub.status || '')) return false
  return !sub.expiresAt || new Date(sub.expiresAt).getTime() - Date.now() <= 14 * 86_400_000
}
function productLine(name: string, icon: string, sub: Subscription, payment?: Payment, detailed = false) {
  let text = new FormattedString('').emoji('🎬', icon).plain(` ${name}\n┗ Статус: `).bold(status(sub, payment))
  if (active(sub)) {
    text = text.plain(`\n┗ Осталось: ${days(sub?.expiresAt)} дн.`)
    if (detailed) text = text.plain(`\n┗ До: ${dateText(sub?.expiresAt)}`)
    if (renewing(payment)) text = text.plain('\n┗ Продление: ⏳ На проверке')
  } else if (detailed && payment?.status === 'rejected' && payment.rejectionReason) text = text.plain(`\n┗ Причина: ${payment.rejectionReason}`)
  return text
}
async function data(teamId: string, userId: number) {
  const team = await getTeamById(teamId)
  if (!team) throw new Error('Team not found')
  if (team.ownerId !== userId && !team.members.some(member => member.telegramId === userId && member.status === 'active')) {
    throw new Error('Раздел доступен только участникам команды')
  }
  const payments = await getLatestPaymentStatesForTeam(teamId)
  const byProduct = new Map<string, Payment>()
  for (const payment of payments) if (!byProduct.has(payment.productId)) byProduct.set(payment.productId, payment)
  return { team, byProduct }
}
const header = (name: string) => new FormattedString('').bold(`👥 КОМАНДА: ${name}`).plain('\n━━━━━━━━━━━━━━\n')
function navigation(kb: InlineKeyboard) {
  kb.text('◀️ НАЗАД', packCb({ a: 'back' })).text('🏠 ГЛАВНОЕ МЕНЮ', packCb({ a: 'home' })).row()
}
export async function teamScreen(userId: number, input: string | { teamId: string }): Promise<ScreenView> {
  const teamId = typeof input === 'string' ? input : input.teamId
  const { team, byProduct } = await data(teamId, userId)
  const owner = await UserModel.findOne({ telegramId: team.ownerId })
  const prop = team.subscriptions.get('propresenter')
  const { nextExpiry } = await propData(teamId, prop)
  let propQuote = new FormattedString('').emoji('🎬', '5251272469175631339').plain(' ProPresenter\n┗ Статус: ').bold(nextExpiry ? '✅ Активна' : status(prop, byProduct.get('propresenter')))
  if (nextExpiry) propQuote = propQuote.plain(`\n┗ Осталось: ${days(nextExpiry)} дн.`)
  if (nextExpiry && renewing(byProduct.get('propresenter'))) propQuote = propQuote.plain('\n┗ Продление: ⏳ На проверке')
  const products = sortedContent()
  const activeContentCount = products.filter(product => active(team.subscriptions.get(product.id))).length
  let contentQuote = new FormattedString('').emoji('🖥', '5373330964372004748').plain(' Контент для экранов\n\n').bold(`Подписок ${activeContentCount}/${products.length}\n`)
  for (const product of products) contentQuote = contentQuote.plain('\n').concat(productLine(product.name, product.icon, team.subscriptions.get(product.id), byProduct.get(product.id))).plain('\n')
  const message = header(team.name).bold('⛪ ПОДПИСКИ\n\n').expandableBlockquote(propQuote).plain('\n\n━━━━━━━━━━━━━━\n').expandableBlockquote(contentQuote).plain('\n━━━━━━━━━━━━━━\n').bold('👑 Администратор команды\n').plain(`${owner?.fio || 'Не найден'}${team.ownerId === userId ? ' (ВЫ)' : ''}\n━━━━━━━━━━━━━━\n`).bold('Состав команды:\n').bold(`👥 Участников: ${team.members.length}`)
  const kb = new InlineKeyboard()
  kb.text('ProPresenter', packCb({ a: 'open', s: 'team_propresenter', p: teamId })).icon('5251272469175631339').row()
  kb.text('КОНТЕНТ ДЛЯ ЭКРАНОВ', packCb({ a: 'open', s: 'team_content', p: teamId })).icon('5373330964372004748').row()
  kb.text('КОМАНДА', packCb({ a: 'open', s: 'team_members', p: teamId })).icon('5296533616224906961').row()
  kb.text('ПОМОЩЬ', packCb({ a: 'open', s: 'support' })).icon('5238025132177369293').row()
  navigation(kb)
  return { photo: './public/my-teams.png', caption: message.caption, caption_entities: message.caption_entities, keyboard: kb }
}

export async function teamProPresenterScreen(userId: number, input: string, ctx?: { api: any }): Promise<ScreenView> {
  const [teamId, requested, pageText] = input.split('.')
  const { team, byProduct } = await data(teamId, userId)
  const prop = team.subscriptions.get('propresenter')
  const { devices, streams, expiryByFlow, nextExpiry } = await propData(teamId, prop)
  const web = webNavigation.getStore()
  const visible = streams.filter(stream => {
    const number = stream.flowNumber
    const expiry = expiryByFlow.get(number)
    const paid = devices.some(device => device.flowNumber === number && device.paidThrough && device.paidThrough.getTime() > Date.now())
    return stream.status === 'active' && expiry && expiry.getTime() > Date.now() &&
      (paid || (active(prop) && Number(prop?.meta?.flowNumber) === number))
  })
  const devicePage = (number: number, page = 0) => packCb({
    a: 'open', s: 'team_propresenter', p: [teamId, number, page].join('.'),
  })
  if (requested !== undefined) {
    const number = Number(requested)
    const stream = visible.find(item => item.flowNumber === number)
    if (!stream) throw new Error('Поток недоступен')
    const rows = await listFlowDevices(number)
    if (web) {
      web.devicePanel = {
        view: 'stream', number, capacity: stream.capacity,
        rows: rows.map(d => ({ name: d.name, own: String(d.teamId) === teamId }))
          .sort((a, b) => Number(b.own) - Number(a.own)),
      }
      return { photo: './public/team-propresenter.png', caption: 'Поток №' + number,
        keyboard: new InlineKeyboard().text('К устройствам команды', packCb({ a: 'open', s: 'team_propresenter', p: teamId })) }
    }
    const pages = Math.max(1, Math.ceil(rows.length / 9))
    const page = Math.min(pages - 1, Math.max(0, Number.parseInt(pageText, 10) || 0))
    const names = rows.slice(page * 9, page * 9 + 9).map((device, index) =>
      (page * 9 + index + 1) + '. ' + device.name.replace(/\s+/g, ' ').slice(0, 80))
    const kb = new InlineKeyboard()
    if (page) kb.text('Предыдущие', devicePage(number, page - 1))
    if (page + 1 < pages) kb.text('Следующие', devicePage(number, page + 1))
    kb.row().text('К устройствам команды', packCb({ a: 'open', s: 'team_propresenter', p: teamId }))
    return { photo: './public/team-propresenter.png', keyboard: kb,
      caption: ['Поток №' + number, 'Активные устройства · ' + rows.length,
        pages > 1 ? 'Страница ' + (page + 1) + ' из ' + pages : '',
        names.join('\n') || 'Активных устройств пока нет.'].filter(Boolean).join('\n\n') }
  }
  const meta = prop?.meta as { flowNumber?: number; chatLink?: string; email?: string; password?: string } | undefined
  const canShowAccess = (expiry?: Date | null) => expiry && new Date(expiry).getTime() > Date.now()
  const hasActiveFlow = [...expiryByFlow.values()].some(date => date && new Date(date).getTime() > Date.now()) || (active(prop) && !!meta?.flowNumber)
  const kb = new InlineKeyboard()
  if (devices.length || ['active', 'expired'].includes(prop?.status || '')) kb.text('УСТРОЙСТВА', packCb({ a: 'open', s: 'devices', p: teamId })).icon(DEVICE_ICON).row()
  for (const stream of visible) kb.text('Все устройства потока №' + stream.flowNumber, devicePage(stream.flowNumber)).icon(DEVICE_ICON).row()
  const links = new Map<number, string>()
  for (const stream of streams) if (canShowAccess(expiryByFlow.get(stream.flowNumber)) && stream.chatLink) links.set(stream.flowNumber, stream.chatLink)
  if (active(prop) && meta?.chatLink && meta.flowNumber && !links.has(meta.flowNumber)) links.set(meta.flowNumber, meta.chatLink)
  for (const [number, link] of links) kb.url(`Чат потока №${number}`, link).icon('5251272469175631339').row()
  if (team.ownerId === userId && !hasActiveFlow) kb.text('ДОБАВИТЬ PROPRESENTER', packCb({ a: 'open', s: 'propresenter', p: teamId })).icon('5397916757333654639').row()
  navigation(kb)
  if (web) {
    const reservations = await ProPresenterWaitlistModel.find({ teamId, status: 'assigned' })
    const groups = deviceGroups(devices, reservations, Number(meta?.flowNumber))
    const access: Extract<UiState['devicePanel'], { view: 'activation' }>['access'] = [...streams]
      .sort((a, b) => a.flowNumber - b.flowNumber).slice(0, 5).map(stream => {
        const expiry = expiryByFlow.get(stream.flowNumber)
        return {
          number: stream.flowNumber, expires: expiry?.toISOString(),
          ...(canShowAccess(expiry) && { email: stream.email || undefined, password: stream.password || undefined }),
        }
      })
    if (!streams.length && active(prop) && (meta?.email || meta?.password))
      access.push({ number: Number(meta.flowNumber) || undefined, email: meta.email, password: meta.password })
    web.devicePanel = {
      view: 'activation', team: team.name, used: devices.length,
      total: groups.reduce((sum, group) => sum + group.total, 0), access,
    }
    return { photo: './public/team-propresenter.png', caption: 'ProPresenter', keyboard: kb }
  }
  let quote = new FormattedString('').emoji('🎬', '5251272469175631339').plain(' ProPresenter\n┗ Статус: ').bold(nextExpiry ? '✅ Активна' : status(prop, byProduct.get('propresenter')))
  if (nextExpiry) quote = quote.plain(`\n┗ Осталось: ${days(nextExpiry)} дн.`)
  if (nextExpiry && renewing(byProduct.get('propresenter'))) quote = quote.plain('\n┗ Продление: ⏳ На проверке')
  if (streams.length) {
    const rates = await renewalRates(streams)
    for (const stream of [...streams].sort((a, b) => a.flowNumber - b.flowNumber).slice(0, 5)) {
      quote = quote.plain(`\n┗ Поток №${stream.flowNumber}`)
      const expiry = expiryByFlow.get(stream.flowNumber)
      if (canShowAccess(expiry)) quote = quote.plain(` · продление ${rates.get(stream.flowNumber)} $/год за устройство`)
      if (canShowAccess(expiry) && stream.email) quote = quote.plain('\n┗ Логин: ').code(stream.email)
      if (canShowAccess(expiry) && stream.password) quote = quote.plain('\n┗ Пароль: ').spoiler(stream.password)
      if (expiry) quote = quote.plain(`\n┗ До: ${dateText(expiry)}`)
    }
    if (streams.length > 5) quote = quote.plain(`\n┗ Ещё потоков: ${streams.length - 5}`)
  } else {
    if (canShowAccess(active(prop) ? prop?.expiresAt : null) && meta?.email) quote = quote.plain('\n┗ Логин: ').code(meta.email)
    if (canShowAccess(active(prop) ? prop?.expiresAt : null) && meta?.password) quote = quote.plain('\n┗ Пароль: ').spoiler(meta.password)
    if (prop?.expiresAt) quote = quote.plain(`\n┗ До: ${dateText(prop.expiresAt)}`)
  }
  quote = quote.plain('\n').emoji('🖥', DEVICE_ICON).plain(` Устройства: ${devices.length}`)
  for (const device of devices.slice(0, 5)) quote = quote.plain(`\n   ┗ ${device.name} · поток №${device.flowNumber}`)
  if (devices.length > 5) quote = quote.plain(`\n   ┗ Ещё ${devices.length - 5} — в разделе «Устройства»`)
  const message = header(team.name).bold('⛪ ПОДПИСКИ\n\n').expandableBlockquote(quote)
  return { photo: './public/team-propresenter.png', caption: message.caption, caption_entities: message.caption_entities, keyboard: kb }
}

export async function teamContentScreen(userId: number, teamId: string, ctx?: { api: any }): Promise<ScreenView> {
  const { team, byProduct } = await data(teamId, userId)
  const products = sortedContent()
  const activeContentCount = products.filter(product => active(team.subscriptions.get(product.id))).length
  let quote = new FormattedString('').emoji('🖥', '5373330964372004748').plain(' Контент для экранов\n\n').bold(`Подписок ${activeContentCount}/${products.length}\n`)
  for (const product of products) quote = quote.plain('\n').concat(productLine(product.name, product.icon, team.subscriptions.get(product.id), byProduct.get(product.id), true)).plain('\n')
  const message = header(team.name).expandableBlockquote(quote)
  const kb = new InlineKeyboard()
  for (const product of products) if (active(team.subscriptions.get(product.id)) && ctx) {
    const invite = await createProtectedChatInvite(ctx.api, product.id, userId, true).catch(() => null)
    if (invite) kb.url(`Чат — ${product.name}`, invite.invite_link).icon(product.icon).row()
  }
  if (team.ownerId === userId) {
    for (const product of products) if (!checking(byProduct.get(product.id)) && shouldShowRenewal(team.subscriptions.get(product.id))) {
      kb.text(`Продлить ${getProduct(product.id)?.name || product.name}`, packCb({ a: 'open', s: product.id, p: teamId })).icon('5346321684574003384').row()
    }
    kb.text('ДОБАВИТЬ ПОДПИСКУ', packCb({ a: 'open', s: 'content_menu', p: teamId })).icon('5397916757333654639').row()
  }
  navigation(kb)
  return { photo: './public/team-content.png', caption: message.caption, caption_entities: message.caption_entities, keyboard: kb }
}

export async function teamMembersScreen(userId: number, input: string): Promise<ScreenView> {
  const [teamId, pageText] = input.split(':')
  const { team } = await data(teamId, userId)
  const owner = await UserModel.findOne({ telegramId: team.ownerId })
  const pageSize = 5
  const lastPage = Math.max(0, Math.ceil(team.members.length / pageSize) - 1)
  const page = Math.min(Math.max(0, Number(pageText) || 0), lastPage)
  const members = team.members.slice(page * pageSize, (page + 1) * pageSize)
  const profiles = await UserModel.find({ telegramId: { $in: members.map(member => member.telegramId) } })
  const byId = new Map(profiles.map(profile => [profile.telegramId, profile]))
  let quote = new FormattedString('').plain('Состав команды:\n').bold(`👥 Участников: ${team.members.length}\n`)
  for (const member of members) {
    const profile = byId.get(member.telegramId)
    quote = quote.plain(`\n${member.telegramId === team.ownerId ? '👑' : '👤'} ${profile?.fio || 'Без имени'}${member.telegramId === userId ? ' (ВЫ)' : ''}`)
      .plain(`\n┗ Username: ${profile?.username ? `@${profile.username}` : 'Не указан'}`)
      .plain(`\n┗ ID: ${member.telegramId}\n`)
  }
  const message = header(team.name).bold('👑 Администратор команды\n').plain(`${owner?.fio || 'Не найден'}${team.ownerId === userId ? ' (ВЫ)' : ''}\n━━━━━━━━━━━━━━\n`).expandableBlockquote(quote)
  const kb = new InlineKeyboard()
  if (page > 0) kb.text('◀️ Предыдущие', packCb({ a: 'open', s: 'team_members', p: `${teamId}:${page - 1}` }))
  if (page < lastPage) kb.text('Следующие ▶️', packCb({ a: 'open', s: 'team_members', p: `${teamId}:${page + 1}` }))
  if (page > 0 || page < lastPage) kb.row()
  if (team.ownerId === userId) kb.text('ДОБАВИТЬ УЧАСТНИКА', packCb({ a: 'open', s: 'add_volunteer', p: teamId })).icon('5258362837411045098').row()
  if (team.ownerId === userId && team.members.some(member => member.telegramId !== userId && member.status === 'active')) {
    kb.text('ПЕРЕДАТЬ ПРАВА', packCb({ a: 'open', s: 'owner_pick', p: teamId })).icon('6129805886383723340').row()
  }
  if (team.ownerId === userId) {
    kb.text('Изменить название', 'team:' + teamId + ':rename').row()
    kb.text('Удалить команду', 'team:' + teamId + ':delete').row()
  }
  navigation(kb)
  return { photo: './public/my-teams.png', caption: message.caption, caption_entities: message.caption_entities, keyboard: kb }
}

export async function teamOwnerTransferScreen(userId: number, input: string): Promise<ScreenView> {
  const [teamId, pageText] = input.split(':')
  const team = await getTeamById(teamId)
  if (!team || team.ownerId !== userId) throw new Error('Передать права может только администратор команды')
  const members = team.members.filter(member => member.telegramId !== userId && member.status === 'active')
  const pageSize = 5
  const lastPage = Math.max(0, Math.ceil(members.length / pageSize) - 1)
  const page = Math.min(Math.max(0, Number(pageText) || 0), lastPage)
  const visible = members.slice(page * pageSize, (page + 1) * pageSize)
  const profiles = await UserModel.find({ telegramId: { $in: visible.map(member => member.telegramId) } })
  const byId = new Map(profiles.map(profile => [profile.telegramId, profile]))
  const kb = new InlineKeyboard()
  for (const member of visible) {
    const profile = byId.get(member.telegramId)
    kb.text((profile?.fio || String(member.telegramId)).slice(0, 50), packCb({ a: 'open', s: 'owner_ok', p: `${teamId}:${member.telegramId}` }))
      .icon('5818715087237549366').row()
  }
  if (page > 0) kb.text('◀️ Предыдущие', packCb({ a: 'open', s: 'owner_pick', p: `${teamId}:${page - 1}` }))
  if (page < lastPage) kb.text('Следующие ▶️', packCb({ a: 'open', s: 'owner_pick', p: `${teamId}:${page + 1}` }))
  if (page > 0 || page < lastPage) kb.row()
  kb.text('◀️ НАЗАД', packCb({ a: 'open', s: 'team_members', p: teamId }))
  return { photo: './public/my-teams.png', caption: members.length ? 'Выберите участника, которому передать права администратора:' : 'Нет участников для передачи прав администратора.', keyboard: kb }
}

export async function teamOwnerConfirmScreen(userId: number, input: string): Promise<ScreenView> {
  const [teamId, targetText] = input.split(':')
  const targetId = Number(targetText)
  const team = await getTeamById(teamId)
  if (!team || team.ownerId !== userId) throw new Error('Передать права может только администратор команды')
  if (!team.members.some(member => member.telegramId === targetId && member.status === 'active')) throw new Error('Участник не найден')
  const target = await UserModel.findOne({ telegramId: targetId })
  const kb = new InlineKeyboard()
    .text('ПОДТВЕРДИТЬ ПЕРЕДАЧУ', packCb({ a: 'own', p: `${teamId}:${targetId}` })).icon('6129805886383723340').row()
    .text('◀️ НАЗАД', packCb({ a: 'open', s: 'owner_pick', p: teamId }))
  return { photo: './public/my-teams.png', caption: `Передать права администратора команды «${team.name}» участнику ${target?.fio || targetId}? После передачи управлять командой сможет новый администратор.`, keyboard: kb }
}
