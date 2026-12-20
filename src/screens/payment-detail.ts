import { streamPrices } from '../services/productPrice.service.js'
// src/screens/payment_details.ts
import { InlineKeyboard } from 'grammy'
import { packCb } from '../core/callback.js'

import type { ScreenView } from '../core/render.js'

function pages({ connectionUsd, renewalUsd } = streamPrices()) {
  return [
  `1/5\n\n` +
    `Администрация ХАБа вам очень признательна, если вы сможете оплатить именно криптовалютой, так как эти переводы привлекают меньше внимания банковских работников к нашим системам / помогают избежать проверок и блокировок по 115-ФЗ, а также налоговых издержек.`,

  `2/5\n\n` +
    `В связи с вышеизложенным уведомляем вас о том, что при переводе в USDT вы сможете значительно сэкономить на покупке подписки.`,

  `3/5\n\n` +
    `Если вы совершаете самостоятельную покупку USDT на любой бирже через P2P (даже с учётом комиссий за перевод), такая покупка выйдет выгоднее.\n\n` +
    `Пример:\n` +
    `подключение ProPresenter стоит ${connectionUsd} $ за устройство в год, продление — ${renewalUsd} $. Цены зависят от потока. При курсе 80₽ за доллар и комиссии 18% подключение обойдётся примерно в ${Math.round(connectionUsd * 80 * 1.18)} ₽; итог зависит от актуального курса и комиссии.`,

  `4/5\n\n` +
    ` Если вы совершаете самостоятельную покупку USDT на любой бирже через Р2Р то даже с учетом всех комиссий за перевод, такая покупка выйдет выгоднее.

Например:
подключение ProPresenter стоит ${connectionUsd} $ за устройство в год, продление — ${renewalUsd} $. Цены зависят от потока. При комиссии 1$ за перевод и курсе 80₽ за доллар подключение обойдётся примерно в ${Math.round((connectionUsd + 1) * 80)} ₽; итог зависит от актуального курса и комиссии.`,

  `5/5\n\n` +
    `Выбирайте удобный способ и пишите админу в случае вопросов.\n` +
    `Мы всегда на связи и поможем с оплатой максимально выгодно и безопасно.`,
  ]
}

export const TOTAL_PAGES = pages().length

export function paymentDetailsScreen(userId: number, params?: { page: number }): ScreenView {
  const page = Math.max(1, Math.min(TOTAL_PAGES, params?.page ?? 1))

  const kb = new InlineKeyboard()

  // Умные стрелки: показываем только доступные
  if (page > 1) {
    kb.text('◀️ ПРЕДЫДУЩАЯ', packCb({ a: 'open', s: 'payment_details', p: { page: page - 1 } }))
  }
  if (page < TOTAL_PAGES) {
    kb.text('СЛЕДУЮЩАЯ ▶️', packCb({ a: 'open', s: 'payment_details', p: { page: page + 1 } }))
  }

  kb.row()

  // Кнопка "Назад к оплате" появляется ТОЛЬКО на последней странице
  if (page === TOTAL_PAGES) {
    kb.text('НАЗАД К ОПЛАТЕ', packCb({ a: 'open', s: 'about_payment' }))
      .icon('5417959552932930299')
      .row()
  }

  kb.text('НА ГЛАВНУЮ', packCb({ a: 'home' })).icon('5465226866321268133')

  return {
    photo: './public/about-payment.png',
    caption: `*ПОДРОБНОСТИ ОБ ОПЛАТЕ*\n\n${pages()[page - 1]}\n\n`,
    keyboard: kb,
  }
}
