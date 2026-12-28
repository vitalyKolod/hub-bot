// src/screens/add-volunteer.ts

import { InlineKeyboard } from 'grammy'
import { FormattedString } from '@grammyjs/parse-mode'

import { webNavigation } from '../state/ui.js'
import { getProduct } from '../config/products.js'
import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'

export function addVolunteerScreen(userId: number, teamId: string): ScreenView {
  const kb = new InlineKeyboard()

  const p = 'add_member:' + teamId
  if (webNavigation.getStore()) kb.text('Выбрать сейчас', packCb({ a: 'pay_product', p })).row()
  else kb.text('Выбрать сейчас', 'team:' + teamId + ':search').row()
  kb.text('Пригласить позже', packCb({ a: 'pay_product', p, m: 'later' })).row()

  if (!webNavigation.getStore()) kb.text('Мои свободные места', 'team:' + teamId + ':seats').row()

  kb.text('◀️ НАЗАД', packCb({ a: 'back' })).text('🏠 НА ГЛАВНУЮ', packCb({ a: 'home' }))

  let message = new FormattedString('')

  message = message
    .bold('ДОБАВЛЕНИЕ УЧАСТНИКА')
    .plain('\n\n')
    .plain('Когда пригласить участника?')
    .plain('\n\n')

  message = message.plain('Сейчас — выбери человека в ХАБе. После проверки чека он получит приглашение.\n\nПозже — оплати место без выбора участника. После проверки чека ты получишь одноразовый код.\n\n')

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
