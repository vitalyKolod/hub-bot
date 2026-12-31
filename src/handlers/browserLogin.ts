import { cabinetUrl } from "../config/cabinet.js"
import { InlineKeyboard, type Context } from 'grammy'
import { issueCode } from '../services/browserLogin.service.js'

export function hubKeyboard() {
  return new InlineKeyboard().url('Открыть ХАБ', cabinetUrl())
}

export async function sendLoginCode(ctx: Context, ticket: string) {
  if (ctx.chat?.type !== 'private' || !ctx.from || ctx.chat.id !== ctx.from.id) return
  const url = process.env.HUB_WEB_ORIGIN || process.env.MINI_APP_URL
  if (!url) {
    await ctx.reply('Вход через браузер пока не настроен.')
    return
  }
  const result = await issueCode(ticket, ctx.from.id, ctx.api.token)
  if (!result) {
    await ctx.reply('Запрос уже использован или истёк. Начни вход на сайте заново.')
    return
  }
  const time = result.expiresAt.toLocaleTimeString('ru-RU', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Moscow',
  })
  const host = new URL(url).host
  await ctx.reply(
    'Код входа в ХАБ\n\n<code>' +
      result.code +
      '</code>\n\nВернись в браузер и введи код на ' +
      host +
      ' до ' +
      time +
      ' МСК. Никому не пересылай код, даже поддержке. Если ты не входил в ХАБ, проигнорируй сообщение.',
    { parse_mode: 'HTML', protect_content: true },
  )
}
