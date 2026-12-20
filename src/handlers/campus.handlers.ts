import { PaymentModel } from '../models/Payment.js'
import { nextDeviceSlot } from '../services/proPresenterDevice.service.js'
import { ProPresenterDeviceModel } from '../models/ProPresenterDevice.js'
import { randomUUID } from 'node:crypto'
import { InlineKeyboard } from 'grammy'
import { Types } from 'mongoose'
import type { MyContext } from '../types/context.js'
import { packCb } from '../core/callback.js'
import { renderScreen } from '../core/render.js'
import { goTo, webNavigation } from '../state/ui.js'
import { getActiveRenewalForFlow, getRenewalSeat, renewalTargetDate } from '../services/proPresenterRenewal.service.js'
import { campusPrices, packagePrice, refreshProductPrices, campaignRate, parseStreamPrice, streamPrices } from '../services/productPrice.service.js'
import { check, grant, live, lineTitle, lineTotal, offer, packages, quota, renewalLines, request, reserve, resources, total, validateCapacity, type Line } from '../services/campus.js'
import { attach, bill, campusAccess, campusTeams, confirmSeats, detach, registerEditor, saveCampus } from '../services/campusStore.js'
import { createSupportTicketForUser, saveSupportMessage } from '../services/support.service.js'
import { SUPPORT_GROUP_ID, ADMIN_GROUP_ID, PROP_STREAM_VERIFY_THREAD_ID } from '../config/env.js'

type Action = { label: string; op: string; arg: string; prompt?: string; quote?: number }
export type CampusSession = {
  flow: number; team: string; admin: boolean; token: string; version: number
  summary?: { header: string[]; rows: string[]; usage?: { gb: number; limit: number } }
  actions: Action[]; input?: Action; selected: string[]; page: number; focus?: { op: string; arg: string }
}
const money = (cents: number) => (cents / 100).toLocaleString('ru-RU') + ' $'
const date = (ms: number) => new Date(ms).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })
const states = { waiting: 'Заявка', reserved: 'К оплате', checking: 'Чек на проверке', paid: 'Оплачено, ожидает выдачи', active: 'Выдано', cancelled: 'Отменено' }
const lineText = (l: Line) => lineTitle(l) + (l.cents ? ' · ' + money(lineTotal(l)) : ' · цена по запросу')
const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

export async function campusStep(ctx: MyContext, data?: string) {
  if (ctx.chat?.type !== 'private' || !ctx.from) return
  const uid = ctx.from.id
  const session = ctx.session
  const [, key, index] = data?.split(':') || []
  const start = key === 'admin' || key === 'team'
  if (start) {
    session.campus = { admin: key === 'admin', flow: Number(index), team: data!.split(':')[3] || '',
      version: -1, token: '', actions: [], selected: [], page: 0 }
    session.waitingForReceipt = false
    session.payment = null
  }
  const s = session.campus
  const a = !data ? s?.input : !start && s?.token === key ? s?.actions[Number(index)] : undefined
  if (!s || (!start && !a)) {
    if (data) await ctx.answerCallbackQuery({ text: 'Открой Campus заново' })
    return
  }
  const { flow, admin } = s
  const paging = a?.op === 'page'
  const op = paging ? s.focus?.op || 'view' : a?.op || 'view'
  const arg = paging ? s.focus?.arg || '' : a?.arg || ''
  s.focus = ['choose','packages','confirm','history'].includes(op) ? { op, arg } : undefined
  const input = clean(ctx.message?.text || '')
  const team = op === 'team' ? arg : s.team
  const kb = new InlineKeyboard()
  const back = admin ? 'ap:stream:' + flow : packCb({ a: 'open', s: 'team_propresenter', p: team })
  const restart = admin ? 'cp:admin:' + flow : 'cp:team:' + flow + ':' + team
  const send = async (text: string) => {
    if (data) await ctx.answerCallbackQuery().catch(() => {})
    if (ctx.callbackQuery?.message?.text && !webNavigation.getStore())
      return ctx.editMessageText(text, { reply_markup: kb })
    return ctx.reply(text, { reply_markup: kb })
  }
  try {
    if (!webNavigation.getStore()) await refreshProductPrices()
    const { c, stream, group, owner, manager, billing, superuser, devices, current } = await campusAccess(flow, team, uid, admin)
    check(start || s.version === c.version, 'Заявки изменились. Обнови данные')
    s.token = randomUUID().slice(0, 12)
    if (s.team !== team) s.selected = []
    s.team = team
    s.input = undefined
    s.summary = undefined
    s.actions = []
    const add = (label: string, op: string, arg = '', prompt?: string, quote?: number) =>
      s.actions.push({ label, op, arg, prompt, quote })
    if (a?.prompt && data) {
      s.input = a
      kb.text('Отмена', restart)
      return await send(a.prompt)
    }
    const now = Date.now()
    const end = stream.expiresAt?.getTime() || 0
    const open = end > now && stream.status === 'active' && current
    const rights = c.rights.filter(r => r.team === team && live(r, now))
    const editors = c.editors.filter(d => d.team === team && (!d.right || rights.some(r => r.id === d.right)))
    const hardware = [...devices.map(d => ({ id: d.id as string, name: d.name })), ...editors]
    const registered = (id?: string) => hardware.find(d => d.id === id)?.name
    const o = c.orders.find(o => o.id === arg && o.team === team)
    const campaign = team ? await getActiveRenewalForFlow(flow) : null
    let rate = campaign ? campaignRate(campaign, team).priceUsd : (stream.personalCents?.get(team) ?? Math.round(streamPrices(stream).renewalUsd * 100)) / 100
    const ballot = campaign && owner ? await getRenewalSeat(campaign.id, team) : null
    const renewalDevices = ballot?.devices.filter(d => d.active !== false && (d.vote === 'yes' || d.paymentStatus === 'paid')) || []
    const changes: string[] = []
    const lines: string[] = ['ProPresenter Campus · поток №' + flow, group?.name || 'Управление ресурсами',
      (stream.status === 'active' ? 'Открыт' : 'Закрыт') + (end ? ' · до ' + date(end) : ' · срок не задан')]
    const purchases = ['storage','cloud','bible','presenter','renew']
    if (purchases.includes(op)) {
      check(owner && open, 'Подать заявку может владелец действующей команды')
      let items: Line[]
      let startAt = now, expires = end
      if (op === 'renew') {
        check(renewalDevices.some(d => d.paymentStatus === 'paid'), 'Сначала подтверди продление Presenter в сборе потока')
        check(campaign?.targetEndsAt && s.selected.length && end === +campaign.cycleEndsAt, 'Проверь период сбора')
        items = renewalLines(c, team, s.selected, end)
        startAt = end
        expires = +renewalTargetDate(campaign)
      } else if (op === 'bible') {
        const [title, count] = input.split('|').map(v => v.trim())
        items = [offer('bible', Number(count || 1), title)]
        expires = 0
      } else if (op === 'presenter') items = [offer('presenter', Number(input), '', Math.round(streamPrices(stream).connectionUsd * 100))]
      else if (op === 'cloud') items = [offer('cloud', Number(input))]
      else items = [offer('storage', Number(arg))]
      if (op === 'storage' || op === 'renew')
        check(a?.quote === total(items), 'Цена изменилась. Обнови Campus и проверь сумму')
      const created = request(c, team, uid, items, expires, now, startAt)
      changes.push(created.id, ...items.map(lineText))
      lines.push(states[created.status] + ' · ' + items.map(lineText).join(', '))
      s.selected = []
    } else if (op === 'approve' || op === 'grant' || op === 'cancel') {
      check(o, 'Заявка не найдена')
      const bible = o.lines.every(l => l.product === 'bible')
      const authorized = bible ? billing : superuser
      if (op === 'cancel') {
        check((owner || authorized) && ['waiting', 'reserved'].includes(o.status), 'Отмена недоступна')
        o.status = 'cancelled'
        o.reason = input || 'Отмена владельцем'
      } else {
        check(authorized, 'Недостаточно прав')
        if (op === 'approve') {
          if (bible) o.lines[0].cents = Math.round(parseStreamPrice(input) * 100)
          reserve(c, o, now)
        } else {
          check(o.payment && await PaymentModel.exists({ _id: o.payment, status: 'accepted', teamId: team,
            'campus.flow': flow, 'campus.order': o.id, 'campus.cents': total(o.lines) }), 'Чек ещё не подтверждён')
          grant(c, o, now)
        }
      }
      changes.push(o.id, o.status, o.reason || '', ...o.lines.map(lineText))
    } else if (op === 'pay') {
      check(owner && o && o.status === 'reserved' && (o.until || 0) > now, 'Счёт недоступен')
      check(!await PaymentModel.exists({ teamId: team, userId: uid, productId: 'propresenter', operation: 'purchase',
        status: { $in: ['pending', 'processing'] } }), 'Предыдущий чек ещё на проверке. Дождись решения перед следующей оплатой.')
      session.campus = undefined
      session.payment = { paymentId: new Types.ObjectId().toString(), product: 'propresenter', teamId: team,
        campus: bill(flow, o), method: null }
      goTo(uid, 'payment')
      await ctx.answerCallbackQuery().catch(() => {})
      return await renderScreen(ctx, uid, 'payment', undefined, { forceNew: true })
    } else if (op === 'capacity' || op === 'extra' || op === 'manager' || op === 'billing') {
      check(superuser, 'Недостаточно прав')
      if (op === 'capacity') {
        check(arg === '50' || arg === '200', 'Некорректная ёмкость')
        changes.push(String(c.capacity), arg)
        c.capacity = arg === '50' ? 50 : 200
      } else if (op === 'extra') {
        const [qty, cost] = input.split('|').map(v => v.trim())
        check(Number.isSafeInteger(+qty) && +qty >= 0 && +qty <= 150, 'Проверь количество мест')
        changes.push(String(c.extra), input)
        c.extra = +qty
        c.supplierCents = cost && cost !== '0' ? Math.round(parseStreamPrice(cost) * 100) : 0
      } else {
        const list = op === 'manager' ? c.managers : c.billing
        const id = Number(input)
        check(Number.isSafeInteger(id) && id > 0 && (op === 'manager' || c.managers.includes(id)), 'Проверь ID администратора потока')
        if (list.includes(id)) {
          list.splice(list.indexOf(id), 1)
          if (op === 'manager') c.billing = c.billing.filter(v => v !== id)
        } else list.push(id)
        changes.push(input, list.includes(id) ? 'добавлен' : 'удалён')
      }
      validateCapacity(c, now)
    } else if (op === 'usage') {
      const gb = Number(input.replace(',', '.'))
      check(manager && team && /^\d+([.,]\d+)?$/.test(input) && Number.isFinite(gb), 'Введи расход в ГБ')
      c.usage[team] = { gb, at: now, by: uid }
      changes.push(input)
    } else if (op === 'rate') {
      check(superuser && group, 'Недостаточно прав')
      const cents = input === '-' ? null : input === '0' ? 0 : Math.round(parseStreamPrice(input) * 100)
      const path = 'personalCents.' + group.id
      const previous = stream.personalCents?.get(group.id)
      if (cents == null) stream.set(path, undefined)
      else stream.set(path, cents)
      await stream.save()
      if (!campaign) rate = cents == null ? streamPrices(stream).renewalUsd : cents / 100
      changes.push(String(previous), input)
      lines.push('Тариф для следующего сбора сохранён')
    } else if (op === 'seats') {
      check(superuser && open && team, 'Недостаточно прав или нет активной подписки')
      confirmSeats(c, team, Number(input), end, now)
      changes.push(input)
    } else if (op === 'register') {
      const seat = rights.find(r => r.product === 'presenter' && r.id === arg)
      check((manager || owner) && open && seat && !seat.device, 'Выбери свободное место Presenter')
      const [name, externalId] = input.split('|').map(v => v.trim())
      check(name?.length >= 2 && name.length <= 80 && externalId && externalId.length <= 80, 'Укажи название и идентификатор')
      check(!devices.some(d => d.externalId === externalId), 'Устройство уже зарегистрировано')
      const d = await ProPresenterDeviceModel.create({ name, externalId, teamId: team, flowNumber: flow,
        slot: await nextDeviceSlot(flow), createdBy: uid, paidThrough: new Date(seat.end),
        history: [{ action: 'added', at: new Date(), toFlow: flow, actorId: uid }] })
      seat.device = d.id
      try { await saveCampus(c, uid, team, 'register', [seat.id, d.id, input].join(' · ')) }
      catch (error) {
        await ProPresenterDeviceModel.deleteOne({ _id: d._id, updatedAt: d.updatedAt })
        throw error
      }
      devices.push(d)
      hardware.push({ id: d.id, name })
    } else if (op === 'editor') {
      check((owner || manager) && current, 'Нет доступа к регистрации')
      const [name, external, space] = input.split('|').map(v => v.trim())
      registerEditor(c, team, name, external, space || '', arg, now)
      changes.push(arg, input)
    } else if (op === 'release') {
      check((owner || manager) && editors.some(e => e.id === arg), 'Нет доступа')
      changes.push(arg, JSON.stringify(editors.find(e => e.id === arg)))
      detach(c, team, arg)
    } else if (op === 'assign') {
      check(owner || manager, 'Нет доступа')
      const [id, device] = arg.split(':')
      const r = rights.find(r => r.id === id)
      check(r, 'Лицензия не найдена')
      changes.push(id, r.device || '', device)
      attach(c, team, id, device, (r.product === 'presenter' ? devices : hardware).map(d => d.id), now)
    } else if (op === 'pick') {
      check(owner && rights.some(r => r.id === arg), 'Нет доступа')
      s.selected = s.selected.includes(arg) ? s.selected.filter(v => v !== arg) : [...s.selected, arg]
    }
    if (changes.length) {
      await saveCampus(c, uid, team, op, changes.join(' · '))
      if (op === 'bible' && group) {
        try {
          const ticket = await createSupportTicketForUser(ctx.api, uid, ctx.from, {
            category: 'propresenter', subcategory: 'request', teamId: team, productIds: ['propresenter'],
          })
          const text = 'Перевод Библии · ' + group.name + ' · поток №' + flow + '\n' + changes[1]
          const msg = await ctx.api.sendMessage(SUPPORT_GROUP_ID, text, { message_thread_id: ticket.threadId })
          await saveSupportMessage({ ticketId: ticket.id, senderType: 'user', senderId: uid, text,
            source: webNavigation.getStore() ? 'web' : 'telegram', telegramDestinationMessageId: msg.message_id })
        } catch { lines.push('Заявка сохранена в Campus. Передать её в поддержку не удалось.') }
      } else if (group && (purchases.includes(op) || op === 'grant' || op === 'approve' || op === 'cancel')) {
        const notice = ['Campus · поток №' + flow, group.name, o ? states[o.status] : 'Новая заявка', ...(o?.lines.map(lineText) || changes.slice(1))].join('\n')
        const target = admin ? group.ownerId : ADMIN_GROUP_ID
        await ctx.api.sendMessage(target, notice, admin ? {} : { message_thread_id: PROP_STREAM_VERIFY_THREAD_ID })
          .catch(() => lines.push('Не удалось отправить уведомление в Telegram'))
      }
    }
    s.version = c.version
    if (!team) {
      const storage = resources(c, 'storage', now), cloud = resources(c, 'cloud', now)
      lines.push('Presenter · ' + resources(c, 'presenter', now).used + ' из 20',
        'Cloud Editor · 2 включено + ' + c.extra + ' куплено. Назначено ' + cloud.used + ', резерв ' + cloud.held + ', свободно ' + cloud.free,
        'Хранилище · ' + c.capacity + ' ГБ. База 50 ГБ, пакеты ' + storage.used + ', резерв ' + storage.held + ', доступно ' + storage.free + ' ГБ')
      if (superuser) {
        lines.push('Затраты на Cloud Editor · ' + money(c.supplierCents), 'Админы · ' + (c.managers.join(', ') || 'нет'), 'Счета на Библии · ' + (c.billing.join(', ') || 'только суперадмин'))
        add(c.capacity === 50 ? 'Подтвердить расширение до 200 ГБ' : 'Подтвердить возврат к 50 ГБ', 'capacity', c.capacity === 50 ? '200' : '50')
        add('Закупка Cloud Editor', 'extra', '', 'Всего дополнительных мест | расходы в долларах')
        add('Изменить состав администраторов', 'manager', '', 'Telegram ID сотрудника с правом настройки потоков. Повторный ввод снимет доступ.')
        add('Право выставлять счета на переводы', 'billing', '', 'Telegram ID администратора потока. Повторный ввод снимет право.')
      }
      for (const t of await campusTeams(c)) {
        const q = quota(c, t.id, now)
        const pending = c.orders.filter(o => o.team === t.id && !['active','cancelled'].includes(o.status)).length
        add(t.name + ' · ' + (q.usage?.gb ?? '—') + ' / ' + q.limit + ' ГБ' + (pending ? ' · заявки ' + pending : ''), 'team', t.id)
      }
    } else {
      const q = quota(c, team, now)
      const active = c.rights.filter(r => r.team === team && live(r, now))
      const seats = active.filter(r => r.product === 'presenter')
      const cloud = active.filter(r => r.product === 'cloud')
      const usage = q.usage
      const filled = usage && q.limit ? Math.min(10, Math.round(usage.gb * 10 / q.limit)) : 0
      lines.push('', 'Presenter · мест ' + seats.length + ', назначено ' + seats.filter(r => registered(r.device)).length,
        'Устройства · ' + (devices.map(d => d.name).join(', ') || 'нет'), 'Продление · ' + rate + ' $ за место, всего ' + money(Math.round(rate * 100) * seats.length),
        'Local Editor · зарегистрировано ' + editors.filter(d => !d.right).length + ' · бесплатно',
        'Cloud Editor · ' + editors.filter(d => d.right).length + ' из ' + cloud.length + ' · ' + money(campusPrices.cloud) + ' за место',
        '', 'Хранилище · ' + q.base + ' + ' + q.extra + ' = ' + q.limit + ' ГБ',
        usage ? '▰'.repeat(filled) + '▱'.repeat(10 - filled) + '  ' + usage.gb + ' ГБ · вручную ' + date(usage.at) : 'Использовано · нет данных',
        q.remaining == null ? '' : (q.remaining < 0 ? 'Превышение · ' : 'Свободно · ') + Math.abs(q.remaining).toLocaleString('ru-RU') + ' ГБ',
        'Пакеты на следующий период · ' + money(active.reduce((sum, r) => r.product === 'storage' ? sum + packagePrice(r.units) : sum, 0)), 'Учёт вручную. ХАБ не проверяет активацию и не удаляет файлы.')
      if (superuser) {
        lines.push('Индивидуальный тариф · ' + (stream.personalCents?.get(team) == null ? 'по потоку' : money(stream.personalCents.get(team)!)))
        add('Личная цена продления', 'rate', '', 'Цена за место в долларах, 0 для бесплатного продления или «-» для тарифа потока. Открытый сбор не изменится.')
        if (open) add('Подтвердить имеющиеся места Presenter', 'seats', '', 'Сколько ранее оплаченных мест добавить после ручной сверки?')
      }
      if (manager) add('Внести расход в ГБ', 'usage', '', 'Сколько ГБ использует команда?')
      if (owner && open) {
        lines.push('Полная стоимость за период до ' + date(end) + ' без перерасчёта за оставшиеся дни.')
        add('Приобрести Presenter · ' + streamPrices(stream).connectionUsd + ' $', 'presenter', '', 'Сколько мест Presenter нужно?')
        add('Приобрести Cloud Editor', 'cloud', '', 'Сколько мест Cloud Editor нужно?')
        add('Увеличить объём', 'packages')
        add('Запросить перевод Библии · от 17,50 $', 'bible', '', 'Название перевода | число лицензий. Точную цену уточнит поддержка.')
      }
      if (op === 'packages') for (const n of packages) add('+' + n + ' ГБ · ' + money(packagePrice(n)), 'storage', String(n), undefined, packagePrice(n))
      add('Синодальный перевод · бесплатно', 'guide')
      if (op === 'guide') lines.push('В ProPresenter открой Библии, затем управление переводами. Найди русский Синодальный перевод и выбери установку. Если его нет в списке, напиши в поддержку ХАБа.')
      if ((owner || manager) && current) add('Зарегистрировать Local Editor', 'editor', '', 'По желанию введи название | идентификатор устройства')
      for (const r of active) {
        const target = registered(r.device)
        const description = r.title + ' №' + (active.filter(x => x.product === r.product).indexOf(r) + 1) + (r.product === 'storage' ? ' · ' + r.units + ' ГБ' : '') + (target ? ' · ' + target : '')
        lines.push(description + (r.end ? ' до ' + date(r.end) : ' · бессрочно, ' + money(r.cents) + ' · ' + date(r.start) + (target ? '' : ' · без устройства')) + (manager && r.source ? ' · ' + r.source : ''))
        if (!owner && !manager) continue
        if (r.product === 'cloud' && !r.device) add('Назначить Cloud Editor', 'editor', r.id, 'Название | идентификатор устройства | пространство команды')
        if (r.product === 'bible' || r.product === 'presenter') {
          add(description + (target ? ' · Изменить устройство' : ' · Назначить'), 'choose', r.id)
          if (op === 'choose' && arg === r.id) {
            if (r.product === 'presenter' && !r.device && open)
              add('Зарегистрировать новый компьютер', 'register', r.id, 'Название | идентификатор устройства')
            if (r.product === 'presenter' && target) lines.push('Для замены или снятия компьютера открой «Устройства». Место сохранится.')
            for (const d of r.product === 'presenter' ? (target ? [] : devices) : hardware)
              add('Подтвердить назначение · ' + d.name, 'assign', r.id + ':' + d.id)
            if (r.device && r.product === 'bible') add('Снять назначение', 'assign', r.id + ':')
          }
        }
        if (owner && campaign && r.end === end && !c.orders.some(order => order.start === end && order.status !== 'cancelled' &&
          order.lines.some(l => l.previous === r.id)) && (r.product === 'storage' || r.product === 'cloud'))
          add((s.selected.includes(r.id) ? '✓ ' : '○ ') + 'Продлить ' + description, 'pick', r.id)
      }
      for (const d of editors) {
        lines.push([d.name, d.external, d.space].filter(Boolean).join(' · '))
        if (owner || manager) add('Освободить · ' + d.name, 'confirm', d.id)
        if (op === 'confirm' && arg === d.id) add('Подтвердить снятие без потери места', 'release', d.id)
      }
      if (owner && campaign && end === +campaign.cycleEndsAt) {
        const selected = renewalLines(c, team, s.selected, end)
        const next = renewalDevices.length * 2.5 + selected.filter(l => l.product === 'storage').reduce((n,l) => n + l.units, 0)
        lines.push('Выбрано Presenter · ' + renewalDevices.length + ' × ' + rate + ' $',
          ...selected.map(lineText),
          'Всего за следующий период · ' + money(Math.round(rate * 100) * renewalDevices.length + total(selected)),
          'Новая квота · ' + next + ' ГБ' + (usage && usage.gb > next ? '. Освободи ' + (usage.gb - next).toLocaleString('ru-RU') + ' ГБ' : ''),
          'Presenter оплачивается отдельно в сборе потока. Текущие права действуют до конца срока.')
        if (selected.length && !campaign.targetEndsAt) lines.push('Счёт появится после подтверждения новой даты потока.')
        if (selected.length && !renewalDevices.some(d => d.paymentStatus === 'paid')) lines.push('Оформи продление Presenter в сборе потока перед оплатой дополнительных услуг.')
        if (selected.length && campaign.targetEndsAt && renewalDevices.some(d => d.paymentStatus === 'paid')) add('Продлить выбранные услуги · ' + money(total(selected)), 'renew', '', undefined, total(selected))
      }
      for (const order of c.orders.filter(v => v.team === team).reverse()) {
        const name = order.lines.map(lineText).join(', ') + ' · №' + order.id.slice(0, 6)
        const canApprove = order.lines[0].product === 'bible' ? billing : superuser
        if (order.status === 'cancelled' || order.status === 'active') {
          if (op === 'history') lines.push(states[order.status] + ' · ' + name + ' · ' + date(order.created) + (order.reason ? ' · ' + order.reason : ''))
          continue
        }
        lines.push(states[order.status] + ' · ' + name + (order.end ? ' до ' + date(order.end) : ' · бессрочно') +
          (order.status === 'reserved' && order.until ? ' · резерв до ' + new Date(order.until).toLocaleString('ru-RU',{timeZone:'Europe/Moscow'}) + ' МСК' : ''))
        if (order.status === 'reserved' && owner) add('Оплатить · ' + name + ' · ' + money(total(order.lines)), 'pay', order.id)
        if (order.status === 'waiting' && canApprove) add('Подтвердить наличие · ' + name, 'approve', order.id,
          order.lines[0].product === 'bible' ? 'Точная цена за одну лицензию в долларах' : undefined)
        if (order.status === 'paid' && canApprove) add('Подтвердить выдачу · ' + name, 'grant', order.id)
        if ((owner || canApprove) && ['waiting','reserved'].includes(order.status)) add('Отменить · ' + name, 'cancel', order.id, manager ? 'Укажи причину отказа' : undefined)
      }
      if (c.orders.some(order => order.team === team)) add('История заказов', 'history')
      if (admin) add('К командам потока', 'team')
    }
    if (op === 'packages' || op === 'choose' || op === 'confirm') {
      const focus = s.actions.filter(action => ['storage', 'assign', 'release', 'register'].includes(action.op))
      s.actions = [...focus, ...s.actions.filter(action => !focus.includes(action))]
    }
    s.page = paging ? Number(a.arg) : 0
    const buttons = s.actions.slice(s.page * 10, s.page * 10 + 10)
    if (s.page) add('Предыдущие', 'page', String(s.page - 1))
    if ((s.page + 1) * 10 < s.actions.length - Number(!!s.page)) add('Следующие', 'page', String(s.page + 1))
    for (const action of s.actions) if (buttons.includes(action) || action.op === 'page')
      kb.text(action.label.slice(0, 100), 'cp:' + s.token + ':' + s.actions.indexOf(action)).row()
    kb.text(admin ? '‹ К потоку' : '‹ К устройствам команды', back)
    const q = team ? quota(c, team, now) : undefined
    s.summary = { header: lines.slice(0, 3), rows: lines.slice(3).filter(Boolean),
      usage: q?.usage ? { gb: q.usage.gb, limit: q.limit } : undefined }
    await send(lines.join('\n').slice(0, 4000))
  } catch (error) {
    session.campus = undefined
    kb.text('Обновить Campus', restart).row().text('Назад', back)
    const reason = error instanceof Error && error.constructor === Error ? error.message : 'Операцию выполнить не удалось. Проверь данные.'
    await send(reason)
  }
}
