import { paymentMethods } from '../services/paymentMethods.js'
import { cryptoQuote } from '../services/cryptoQuote.js'
// crypto-payment.ts
import { InlineKeyboard } from 'grammy'
import { FormattedString } from '@grammyjs/parse-mode'

import { packCb } from '../core/callback.js'
import { getProduct } from '../config/products.js'
import { getOrCreateCart, getPendingItems, getCartTotal } from '../services/cart.service.js'
import { getRenewalCampaign } from '../services/proPresenterRenewal.service.js'

import type { ScreenView } from '../core/render.js'

export async function cryptoPaymentScreen(
  userId: number,
  params?: {
    network: string
    product?: string
    teamId?: string
  },
  ctx?: any
): Promise<ScreenView> {
  const kb = new InlineKeyboard()

  kb.text(
    'Я ОПЛАТИЛ(А)',
    packCb({
      a: 'paid',
    })
  )
    .icon('5317013291602553603')
    .row()

  kb.row()

  kb.text(
    '◀️ НАЗАД',
    packCb({
      a: 'open',
      s: 'crypto_method',
    })
  )

  kb.text(
    'К СПОСОБАМ',
    packCb({
      a: 'open',
      s: 'payment',
    })
  ).icon('5332600543963522398')

  const item = (await paymentMethods()).items.find(i => i.kind === 'crypto' && i.id === params?.network)
  if (!item) return { photo: './public/payment.png', caption: 'Сеть недоступна. Выбери способ заново.', keyboard: new InlineKeyboard().text('К способам', packCb({ a: 'open', s: 'payment' })) }
  const wallet = item.details
  const networkName = item.name.toUpperCase()

  let productName = ''
  let amount: number | null = null

  if (params?.product === 'cart' && params.teamId) {
    const cart = await getOrCreateCart(params.teamId)
    const items = getPendingItems(cart)

    productName = items.map((i: any) => getProduct(i.product)?.name || i.product).join(', ')

    amount = getCartTotal(cart, 'usd')
  } else {
    const productConfig = getProduct(params?.product || '')

    productName = productConfig?.name || params?.product || ''

    amount = cryptoQuote(true, params?.product || '')
  }
  const campaignId = ctx?.session?.payment?.renewalCampaignId
  if (campaignId) {
    const campaign = await getRenewalCampaign(campaignId)
    if (campaign) {
      const quantity = campaign.billingMode === 'device' ? ctx?.session?.payment?.renewalDeviceIds?.length || 0 : 1
      productName = `Продление ProPresenter · поток №${campaign.flowNumber} · ${quantity} устройств`
      amount = cryptoQuote(true, 'propresenter', campaign, quantity)
    }
  }

  let message = new FormattedString('')

  message = message
    .emoji('▫️', '5328309412073335328')
    .plain(' ')
    .bold('ОПЛАТА — КРИПТА')
    .plain('\n\n')

  message = message.plain('Проверьте данные перед переводом.').plain('\n\n')

  let order = new FormattedString('')

  order = order.plain('Товар: ').bold(productName).plain('\n')

  order = order.plain('Сеть: ').bold(networkName).plain('\n')

  order = order
    .plain('Сумма: ')
    .bold(amount !== null ? `${amount.toLocaleString('ru-RU')} USDT` : 'по договорённости')

  message = message.blockquote(order, true).plain('\n\n')

  message = message.emoji('💰', '5296738331546098668').bold('РЕКВИЗИТЫ').plain('\n\n')

  message = message.code(wallet).plain('\n\n')

  message = message.italic('Нажмите на адрес, чтобы скопировать').plain('\n\n')

  let receiver = new FormattedString('')

  receiver = receiver.plain('Сеть: ').bold(networkName)

  message = message.blockquote(receiver, true).plain('\n\n')

  message = message.plain('После перевода нажмите ').bold('«Я ОПЛАТИЛ(А)»').plain('.')

  return {
    order: {
      product: params?.product || '', name: productName, usd: amount,
      transfer: { zoom: item.zoom, icon: item.icon, method: networkName, details: wallet },
    },
    photo: './public/methods-crypto.jpg',

    caption: message.caption,
    caption_entities: message.caption_entities,

    keyboard: kb,
  }
}
