import { paymentMethods } from '../services/paymentMethods.js'
import { InlineKeyboard } from 'grammy'
import { FormattedString } from '@grammyjs/parse-mode'

import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'

export async function sbpMethodsScreen(userId: number, params?: unknown, ctx?: any): Promise<ScreenView> {
  const card = ctx?.session?.payment?.rubType === 'card'
  const { items } = await paymentMethods()
  const kb = new InlineKeyboard()

  const kind = card ? ctx.session.payment.rubCardType : 'sbp'
  const methodIcons: Record<string, { icon: string; zoom?: number }> = {}
  const icons: Record<string, string> = { tbank: '5341547063920320472', ozon: '5463148170869482726', alfa: '5397797559106285689' }
  for (const item of items.filter(item => item.kind === kind)) {
    kb.text(item.name + ' · •' + item.details.replace(/\D/g, '').slice(-4), packCb({ a: 'rub_bank', m: item.id }))
    if (item.icon) methodIcons[item.id] = { icon: item.icon, zoom: item.zoom }
    if (icons[item.id]) kb.icon(icons[item.id])
    kb.row()
  }

  kb.row()

  kb.text(
    '◀️ НАЗАД',
    packCb({
      a: 'open',
      s: card ? 'rub_card_methods' : 'rub_methods',
    })
  )

  kb.text(
    'К СПОСОБАМ',
    packCb({
      a: 'open',
      s: 'payment',
    })
  ).icon('5332600543963522398')

  let message = new FormattedString('')

  message = message
    .emoji('▫️', '5368446439800197476')
    .plain(' ')
    .bold(card ? (kind === 'mir' ? 'ПЕРЕВОД НА КАРТУ МИР' : 'ПЕРЕВОД НА КАРТУ MASTERCARD') : 'ОПЛАТА ЧЕРЕЗ СБП')
    .plain('\n\n')

  message = message.plain('Выберите банк для оплаты:').plain('\n\n')

  let quote = new FormattedString('')

  quote = quote
    .emoji('📱', '5980930633298350051')
    .plain(' ')
    .plain(card ? 'Перевод по номеру карты' : 'Перевод по номеру телефона')
    .plain('\n')

  quote = quote
    .emoji('⚡', '5980930633298350051')
    .plain(' ')
    .plain('Средства зачисляются моментально')

  message = message.blockquote(quote, true).plain('\n\n')

  message = message.plain('Выберите подходящий банк ниже.')

  return {
    methodIcons,
    photo: './public/methods-rub.jpg',

    caption: message.caption,
    caption_entities: message.caption_entities,

    keyboard: kb,
  }
}
