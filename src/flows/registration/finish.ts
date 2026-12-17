import { renderScreen } from '../../core/render.js'
import { goHome } from '../../state/ui.js'
import { InlineKeyboard } from 'grammy'
import { UserModel } from '../../models/User.js'
import { ADMIN_GROUP_ID } from '../../config/env.js'

function escapeHtml(value: unknown) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
}

export async function sendRegistrationAdminNotification(ctx: any, userId: number) {
  const profile = await UserModel.findOne({ telegramId: userId })
  if (!profile) throw new Error(`Registered user ${userId} was not found`)

  const username = String(profile.username || ctx.from?.username || '').replace(/^@/, '')
  const text = [
    '🆕 <b>НОВАЯ РЕГИСТРАЦИЯ</b>',
    '────────────',
    '',
    `👤 <b>ФИО:</b> ${escapeHtml(profile.fio || '—')}`,
    `🏙 <b>Город:</b> ${escapeHtml(profile.city || '—')}`,
    `⛪ <b>Церковь:</b> ${escapeHtml(profile.church || '—')}`,
    '',
    `😎 <b>Юзернейм:</b> ${username ? `@${escapeHtml(username)}` : '—'}`,
    `🆔 <b>ID:</b> <code>${userId}</code>`,
    '',
    `🕒 ${new Date().toLocaleString('ru-RU', { timeZone: 'Europe/Moscow' })}`,
  ].join('\n')

  console.info(
    `[registration] Sending admin notification userId=${userId} chatId=${ADMIN_GROUP_ID} destination=general`
  )
  await ctx.api.sendMessage(ADMIN_GROUP_ID, text, {
    parse_mode: 'HTML',
    reply_markup: new InlineKeyboard().url('👤 Открыть Telegram-профиль', `tg://user?id=${userId}`),
  })
  console.info(
    `[registration] Admin notification sent userId=${userId} chatId=${ADMIN_GROUP_ID} destination=general`
  )
}

export async function welcomeToHub(ctx: any, userId: number, teamName: string, fromWeb: boolean) {
  const url = process.env.HUB_WEB_ORIGIN || process.env.MINI_APP_URL
  const web = url ? new URL(url) : undefined
  await ctx.api.sendMessage(
    userId,
    '🎉 Регистрация завершена! Добро пожаловать в ХАБ.' +
      '\n\nМы создали команду «' + teamName + '». Ты администратор этой команды. Название можно изменить в разделе «Мои команды».' +
      (web
        ? '\n\nВ веб-версии ХАБа можно управлять командами, приглашать участников и подключать подписки.' +
          (fromWeb ? ' Вернись на открытую страницу и введи код из следующего сообщения.'
            : ' Для входа выбери «Войти через Telegram».' + (web.protocol === 'https:' ? '' : ' ' + web.origin))
        : '\n\nТеперь можно подключить подписку или вступить в другую команду.'),
    web?.protocol === 'https:' && !fromWeb
      ? { reply_markup: new InlineKeyboard().url('Открыть веб-версию ХАБа', web.href) }
      : {}
  )
}

export async function finishRegistration(ctx: any, userId: number) {
  goHome(userId)

  await renderScreen(ctx, userId, 'main', undefined, {
    forceNew: true,
  })
  const profile = await UserModel.findOne({ telegramId: userId })
  if (profile?.pendingProPresenterRenewalId) {
    await UserModel.updateOne({ telegramId: userId }, { $set: { pendingProPresenterRenewalId: null } })
    const { showRenewalEntry } = await import('../../handlers/proPresenterRenewal.handlers.js')
    await showRenewalEntry(ctx, profile.pendingProPresenterRenewalId)
  }
}
