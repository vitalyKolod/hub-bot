import { InlineKeyboard, InputFile } from 'grammy'
import type { MyContext } from '../types/context.js'
import { renderScreen } from '../core/render.js'
import { goHome, goTo } from '../state/ui.js'
import { adminUpdateTeamName } from '../services/adminPanel.service.js'
import { getTeamById, validateTeamName } from '../services/team.service.js'
import { checkRecipient, manageInvites } from '../api/teamInvitations.js'
import { handlePayProduct } from './payment.handlers.js'
import { confirmTeamDeletion } from './teamDeletion.js'

export async function handleTeamTools(ctx: MyContext, data: string) {
  const [, id, action, value] = data.split(':')
  const uid = ctx.from!.id
  const team = ctx.chat?.type === 'private' && /^[a-f0-9]{24}$/.test(id) ? await getTeamById(id) : null
  if (!team || team.ownerId !== uid) {
    await ctx.answerCallbackQuery({ text: 'Действие доступно только администратору команды.', show_alert: true })
    return
  }
  const back = () => renderScreen(ctx, uid, 'team_members', id)
  if (action === 'back') return back()
  if (action === 'seats') {
    const slots = await manageInvites(team, uid, {})
    if (!Array.isArray(slots)) return
    const available = slots.filter(slot => !slot.recipient)
    if (!available.length) return ctx.answerCallbackQuery({ text: 'Свободных мест пока нет', show_alert: true })
    await ctx.reply('Свободных мест: ' + available.length + '\nПередай один код участнику для раздела «Мои команды».')
    for (let i = 0; i < available.length; i += 100)
      await ctx.reply(available.slice(i, i + 100).map(slot => '<code>' + slot.code + '</code>').join('\n'), { parse_mode: 'HTML' })
    return
  }
  if (action === 'rename' || action === 'search') {
    ctx.session.teamInput = { id, kind: action }
    await ctx.editMessageCaption({
      caption: action === 'rename' ? 'Введи новое название команды «' + team.name + '» (от 3 до 50 символов).'
        : 'Введи имя, @ник или Telegram ID участника. Он должен быть зарегистрирован в ХАБе.',
      reply_markup: new InlineKeyboard().text('Отмена', 'team:' + id + ':back'),
    })
    return
  }
  if (action === 'pick') {
    try {
      await checkRecipient(team, Number(value), true)
    } catch (error) {
      await ctx.answerCallbackQuery({ text: (error as Error).message, show_alert: true })
      return
    }
    await handlePayProduct(ctx, uid, 'add_member', id, Number(value))
    return
  }
  await confirmTeamDeletion(ctx, id, team.name, false, action, value, async () => { await back() }, async () => {
    goHome(uid)
    goTo(uid, 'team_list')
    await renderScreen(ctx, uid, 'team_list')
  })
}

export async function handleTeamInput(ctx: MyContext, text: string) {
  const { id, kind } = ctx.session.teamInput!
  const uid = ctx.from!.id
  const team = await getTeamById(id)
  if (team?.ownerId !== uid) {
    ctx.session.teamInput = undefined
    return ctx.reply('Команда недоступна.')
  }
  if (kind === 'rename') {
    let name: string
    try { name = validateTeamName(text, 3) }
    catch (error) { return ctx.reply((error as Error).message) }
    const result = await adminUpdateTeamName(id, name, undefined, uid)
    ctx.session.teamInput = undefined
    if (!result.matchedCount) return ctx.reply('Команда недоступна.')
    await renderScreen(ctx, uid, 'team_members', id, { forceNew: true })
    return
  }
  try {
    const result = await manageInvites(team, uid, { action: 'search', query: text })
    if (!('items' in result)) return
    const kb = new InlineKeyboard()
    for (const person of result.items) {
      const label = (person.fio || 'Участник') + (person.username ? ' · @' + person.username : ' · ' + person.telegramId)
      kb.text(label, 'team:' + id + ':pick:' + person.telegramId).row()
    }
    kb.text('Отмена', 'team:' + id + ':back')
    await ctx.replyWithPhoto(new InputFile('./public/add-volunteer.png'), {
      caption: result.items.length ? 'Для кого оплатить место в команде «' + team.name + '»?'
        : 'Никого не нашли. Проверь имя или ID. Если человек ещё не в ХАБе, попроси его зарегистрироваться.',
      reply_markup: kb,
    })
  } catch (error) {
    await ctx.reply('Не удалось найти участника. Повтори поиск через минуту.')
  }
}
