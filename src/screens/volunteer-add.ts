// src/screens/add-volunteer.ts

import { InlineKeyboard } from 'grammy'
import { FormattedString } from '@grammyjs/parse-mode'

import { webNavigation } from '../state/ui.js'
import { getProduct } from '../config/products.js'
import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'

export function addVolunteerScreen(userId: number, teamId: string): ScreenView {
  const kb = new InlineKeyboard()

  if (!webNavigation.getStore()) kb.text('Выбрать участника', 'team:' + teamId + ':search').row()
  else kb.text(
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

  message = message.plain('Выберите зарегистрированного пользователя ХАБа и оплатите место. После подтверждения оплаты приглашение будет доступно только выбранному участнику.\n\n')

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
