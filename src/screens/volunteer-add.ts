// src/screens/add-volunteer.ts

import { InlineKeyboard } from 'grammy'
import { FormattedString } from '@grammyjs/parse-mode'

import { getProduct } from '../config/products.js'
import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'

export function addVolunteerScreen(userId: number, teamId: string): ScreenView {
  const kb = new InlineKeyboard()

  kb.text(
    'ОПЛАТИТЬ',
    packCb({
      a: 'pay_product',
      p: `add_member:${teamId}`,
    })
  )
    .icon('5318912792428814144')
    .row()

  kb.text('◀️ НАЗАД', packCb({ a: 'back' })).text('🏠 НА ГЛАВНУЮ', packCb({ a: 'home' }))

  let message = new FormattedString('')

  message = message
    .bold('ДОБАВЛЕНИЕ УЧАСТНИКА')
    .plain('\n\n')
    .plain('Как это работает:')
    .plain('\n\n')

  let steps = new FormattedString('')

  steps = steps
    .emoji('1️⃣', '5188325338291122405')
    .plain(' Вы оплачиваете добавление одного участника.\n\n')

    .emoji('2️⃣', '5190877111505661578')
    .plain(' После подтверждения оплаты бот пришлёт вам персональную ссылку-приглашение.\n\n')

    .emoji('3️⃣', '5190668586548473202')
    .plain(' Вы отправляете эту ссылку человеку, которого хотите добавить.\n\n')

    .emoji('4️⃣', '5190528261376978203')
    .plain(
      ' Он переходит по ссылке, проходит короткую регистрацию (если ещё не регистрировался) и сразу попадает в вашу команду.'
    )

  message = message.blockquote(steps, true).plain('\n\n')

  message = message
    .emoji('⚠️', '5213181173026533794')
    .bold('Важно:')
    .plain(
      ' ссылка одноразовая — после первого принятия она станет недействительной.'
    )
    .plain('\n\n')

  const item = getProduct('add_member')!
  const price = item.priceRub == null ? 'по договорённости' : item.priceRub.toLocaleString('ru-RU') + ' ₽'
  message = message.bold('Стоимость: ').plain(price)

  return {
    order: { product: item.id, name: item.name, rub: item.priceRub, usd: item.priceUsd },
    photo: './public/add-volunteer.png',
    caption: message.caption,
    caption_entities: message.caption_entities,
    keyboard: kb,
  }
}
