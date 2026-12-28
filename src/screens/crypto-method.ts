import { paymentMethods } from '../services/paymentMethods.js'
import { InlineKeyboard } from 'grammy'
import { packCb } from '../core/callback.js'

import type { ScreenView } from '../core/render.js'

export async function cryptoMethodScreen(userId: number, ctx: any): Promise<ScreenView> {
  const { items } = await paymentMethods()
  const kb = new InlineKeyboard()

  const methodIcons: Record<string, { icon: string; zoom?: number }> = {}
  const icons: Record<string, string> = { trc20: '5397915949879801627', erc20: '5433940370327088945', ton: '5370546279375982437', bybit: '5472387796574418157' }
  for (const item of items.filter(item => item.kind === 'crypto')) {
    kb.text(item.name, packCb({ a: 'crypto_selected', m: item.id }))
    if (item.icon) methodIcons[item.id] = { icon: item.icon, zoom: item.zoom }
    if (icons[item.id]) kb.icon(icons[item.id])
    kb.row()
  }
  kb.row()
  kb.text('◀️ Назад', packCb({ a: 'open', s: 'payment' }))

    .text('В каталог', packCb({ a: 'open', s: 'add_subscription' }))
    .icon('5312361253610475399')

  return {
    methodIcons,
    photo: './public/methods-crypto.jpg',
    caption:
      `*ОПЛАТА — КРИПТА*\n\nВыберите сеть для перевода:\n\n` +
      `После выбора адрес кошелька появится автоматически с возможностью копирования.`,
    keyboard: kb,
  }
}
