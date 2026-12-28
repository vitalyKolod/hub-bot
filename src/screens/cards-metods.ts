import { paymentMethods } from '../services/paymentMethods.js'
import { InlineKeyboard } from 'grammy'
import { FormattedString } from '@grammyjs/parse-mode'

import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'

export async function cardMethods(userId: number, ctx: any): Promise<ScreenView> {
  const { items } = await paymentMethods()
  const kb = new InlineKeyboard()

  if (items.some(item => item.kind === 'mir'))
    kb.text('МИР', packCb({ a: 'rub_card_type', m: 'mir' })).icon('5461071584246638157').row()
  if (items.some(item => item.kind === 'mastercard'))
    kb.text('Mastercard', packCb({ a: 'rub_card_type', m: 'mastercard' })).icon('5190642511802022990').row()

  kb.row()

  kb.text(
    '◀️ НАЗАД',
    packCb({
      a: 'open',
      s: 'rub_methods',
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
    .emoji('▫️', '5445001203899456524')
    .plain(' ')
    .bold('ОПЛАТА БАНКОВСКОЙ КАРТОЙ')
    .plain('\n\n')

  message = message.plain('Выберите платёжную систему вашей карты:').plain('\n\n')

  let quote = new FormattedString('')

  quote = quote
    .emoji('▫️', '5980930633298350051')
    .plain('Перевод по номеру карты')
    .plain('\n')

  quote = quote
    .emoji('▫️', '5980930633298350051')
    .plain('После выбора системы вы получите дальнейшие инструкции')

  message = message.blockquote(quote, true).plain('\n\n')

  message = message.plain('Выберите подходящий вариант ниже.')

  return {
    photo: './public/methods-rub.jpg',

    caption: message.caption,
    caption_entities: message.caption_entities,

    keyboard: kb,
  }
}
