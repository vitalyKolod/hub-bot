import { paymentMethods } from '../services/paymentMethods.js'
// src/screens/rub_payment.ts
import { InlineKeyboard } from 'grammy'
import { packCb } from '../core/callback.js'

import type { ScreenView } from '../core/render.js'

export async function rubMethodsScreen(userId: number, params: any, ctx: any): Promise<ScreenView> {
  const { items } = await paymentMethods()
  const kb = new InlineKeyboard()

  if (items.some(item => item.kind === 'mir' || item.kind === 'mastercard')) kb.text('На карту', packCb({ a: 'rub_type', m: 'card' }))
    .icon('5361847652046611502')
    .row()
  if (items.some(item => item.kind === 'sbp')) kb.text('По СБП', packCb({ a: 'rub_type', m: 'sbp' }))
    .icon('5368446439800197476')
    .row()
  kb.row()
  kb.text('◀️ Назад', packCb({ a: 'open', s: 'payment' }))
    .text('В каталог', packCb({ a: 'open', s: 'add_subscription' }))
    .icon('5312361253610475399')

  return {
    photo: './public/methods-rub.jpg', // тот же зелёный фон
    caption: `*ОПЛАТА — РУБЛИ*\n\n` + `Выберите способ перевода:\n\n`,

    keyboard: kb,
  }
}
