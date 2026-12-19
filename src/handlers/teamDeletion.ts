import { InlineKeyboard, type Context } from 'grammy'
import { advanceDeletion, currentDeletion, delayMs, deletionKey, deletionWarning, startDeletion } from '../services/teamDeletion.js'
import { adminDeleteTeam } from '../services/adminPanel.service.js'

export async function confirmTeamDeletion(ctx: Context, id: string, name: string, admin: boolean,
  action: string, token: string | undefined, cancel: () => Promise<void>, done: () => Promise<void>) {
  const uid = ctx.from!.id
  const key = deletionKey('bot', admin, uid, id)
  const prefix = admin ? 'ap:t:' + id : 'team:' + id
  const button = (step: string, nonce: string) => prefix + ':' + step + ':' + nonce
  const show = async (text: string, keyboard: InlineKeyboard) => {
    if (admin) await ctx.editMessageText(text, { reply_markup: keyboard })
    else await ctx.editMessageCaption({ caption: text, reply_markup: keyboard })
  }
  if (action === 'delete') {
    const nonce = startDeletion(key)
    const keyboard = (ready: boolean) => new InlineKeyboard()
      .text(ready ? 'Удалить команду' : '⏳ Подождите 5 секунд', button(ready ? 'next' : 'wait', nonce)).row()
      .text('Отмена', button('cancel', nonce))
    await show('Удалить команду «' + name + '»?\n\n' + deletionWarning, keyboard(false))
    setTimeout(() => {
      if (currentDeletion(key, nonce))
        void ctx.editMessageReplyMarkup({ reply_markup: keyboard(true) }).catch(() => {})
    }, delayMs).unref()
    return
  }
  // Telegram may miss the scheduled keyboard edit. Recheck the delay on tap.
  if (action === 'wait' && (currentDeletion(key, token)?.ready ?? 0) > Date.now()) {
    await ctx.answerCallbackQuery({ text: 'Подождите, пока кнопка станет активной.' }).catch(() => {})
    return
  }
  const step = action === 'next' || action === 'wait' ? 'confirm' : action === 'final' ? 'delete' : 'cancel'
  const result = advanceDeletion(key, token, step)
  if (!result) {
    await ctx.answerCallbackQuery({ text: 'Подтверждение устарело. Откройте удаление заново.' }).catch(() => {})
    return
  }
  if (step === 'cancel') return cancel()
  if (typeof result === 'string') {
    await show('Точно удалить «' + name + '» и все подписки без возврата средств?\n\nЭто последнее подтверждение.',
      new InlineKeyboard().text('Да, удалить навсегда', button('final', result)).row()
        .text('Отмена', button('cancel', result)))
    return
  }
  await adminDeleteTeam(id, admin ? uid : undefined, admin ? undefined : uid)
  await done()
}
