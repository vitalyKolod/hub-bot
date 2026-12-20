import { renewalRates, streamPrices } from '../services/productPrice.service.js'
// src/screens/propresenter.ts

import { InlineKeyboard } from 'grammy'
import { FormattedString } from '@grammyjs/parse-mode'

import { packCb } from '../core/callback.js'
import type { ScreenView } from '../core/render.js'
import { getStreamByNumber } from '../services/proPresenterStream.service.js'
import { getActiveProPresenterFlowNumber } from '../services/team.service.js'

export async function propresenterScreen(userId: number, teamId: string): Promise<ScreenView> {
  const kb = new InlineKeyboard()
  const flowNumber = await getActiveProPresenterFlowNumber(teamId)

  const stream = flowNumber ? await getStreamByNumber(flowNumber) : null
  const prices = streamPrices(stream)
  const renewal = stream ? (await renewalRates([stream], teamId)).get(stream.flowNumber) : prices.renewalUsd
  if (flowNumber) {
    kb.text(`✅ УЖЕ ЕСТЬ ПОТОК №${flowNumber}`, packCb({ a: 'noop' })).row()
  } else {
    kb.text(
      'ПРИСОЕДИНИТЬСЯ К ПОТОКУ',
      packCb({
        a: 'open',
        s: 'propresenter_check',
        p: teamId,
      })
    )
      .icon('5215209935188534658')
      .row()
  }

  kb.url('ОСТАЛИСЬ ВОПРОСЫ?', 'https://t.me/hubbbhelp_bot').icon('5436113877181941026').row()

  kb.text('◀️ НАЗАД', packCb({ a: 'back' }))

  let message = new FormattedString('')

  let info = new FormattedString('')

  info = info
    .emoji('📖', '5980930633298350051')
    .plain(
      ' Профессиональная программа для управления слайдами, видео, текстом и worship-контентом в церквях.\n\n'
    )

    .emoji('✨', '5980930633298350051')
    .plain(
      ' Основные возможности программы позволяют создавать презентации, управлять видео, текстами песен и другим контентом.\n\n'
    )

    .emoji('💰', '5980930633298350051')
    .plain(
      flowNumber ? ` Продление — ${renewal} $ за устройство в год.\n\n`
        : ` Подключение — ${prices.connectionUsd} $ за устройство в год.\n\n`
    )

    .emoji('📡', '5980930633298350051')
    .plain(' Доступ предоставляется через приватный ПОТОК.')

  message = message
    .emoji('ℹ️', '5251272469175631339')
    .bold('ProPresenter')
    .plain('\n')
    .blockquote(info, true)
    .plain('\n\n')
    .plain('Выберите действие ниже:')

  return {
    photo: './public/propres.jpg',
    caption: message.caption,
    caption_entities: message.caption_entities,
    keyboard: kb,
  }
}
