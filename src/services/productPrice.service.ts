import { ProPresenterRenewalCampaignModel } from '../models/ProPresenterRenewal.js'
import { PRODUCTS } from '../config/products.js'
import { ProductPriceModel } from '../models/ProductPrice.js'

export const RUB_PER_USD = 100

export function validatePriceRub(value: string): number {
  const normalized = value.trim().replace(/\s/g, '').replace(/₽|руб(?:лей|ля|ль)?\.?$/i, '')
  if (!/^\d+$/.test(normalized)) throw new Error('Введите целую сумму в рублях, например 850')
  const amount = Number(normalized)
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Цена должна быть положительным целым числом')
  return amount
}

export function priceUsd(priceRub: number): number {
  return priceRub / RUB_PER_USD
}

export function formatPricePair(priceRub: number): string {
  return `${priceRub.toLocaleString('ru-RU')} ₽ — ${priceUsd(priceRub).toLocaleString('ru-RU')} $`
}

export const streamPriceLabels = { connectionUsd: 'Подключение, $', renewalUsd: 'Продление, $' }
export type StreamPriceField = keyof typeof streamPriceLabels

let renewalUsd = 40

export function streamPrices(stream?: Partial<Record<StreamPriceField, number | null>> | null) {
  const renewal = stream?.renewalUsd ?? renewalUsd
  const rub = Number(process.env.PROP_DEVICE_PRICE_RUB || 4000)
  return {
    connectionUsd: stream?.connectionUsd ?? PRODUCTS.propresenter.priceUsd!,
    renewalUsd: renewal,
    renewalRub: stream?.renewalUsd == null && renewal === 40 ? rub : Math.round(renewal * RUB_PER_USD),
  }
}

export function deviceTotalUsd(usd: number, quantity: number) {
  return Math.round(usd * 100) * quantity / 100
}

export async function renewalRates(streams: { flowNumber: number; renewalUsd?: number | null }[]) {
  const rates = new Map(streams.map(stream => [stream.flowNumber, streamPrices(stream).renewalUsd]))
  if (!rates.size) return rates
  const campaigns = await ProPresenterRenewalCampaignModel.find({
    flowNumber: { $in: [...rates.keys()] }, status: 'active', billingMode: 'device',
  }).select('flowNumber priceUsd').lean()
  for (const campaign of campaigns) rates.set(campaign.flowNumber, campaign.priceUsd)
  return rates
}

export function parseStreamPrice(value: string) {
  const text = value.trim().replace(',', '.')
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text) || Number(text) <= 0)
    throw new Error('Введи цену в долларах больше нуля, например 40 или 40,50')
  return Number(text)
}

export async function setDefaultStreamPrice(field: StreamPriceField, value: number) {
  const productId = 'propresenter.' + field
  const priceRub = Math.round(value * RUB_PER_USD)
  await ProductPriceModel.findOneAndUpdate({ productId }, { $set: { priceRub } }, { upsert: true, runValidators: true })
  applyPrice(productId, priceRub)
}

function applyPrice(productId: string, rub: number) {
  if (productId === 'propresenter.renewalUsd') { renewalUsd = priceUsd(rub); return }
  if (productId === 'propresenter.connectionUsd') { PRODUCTS.propresenter.priceUsd = priceUsd(rub); return }
  const product = PRODUCTS[productId]
  if (!product) return
  product.priceRub = rub
  product.priceUsd = priceUsd(rub)
}

export async function refreshProductPrices() {
  const records = await ProductPriceModel.find({}).lean()
  for (const record of records) applyPrice(record.productId, record.priceRub)
}

export async function setProductPrice(productId: string, rub: number) {
  const product = PRODUCTS[productId]
  if (!product || product.priceRub === null || !product.cartable) throw new Error('Цена этой подписки недоступна для редактирования')
  if (!Number.isSafeInteger(rub) || rub <= 0) throw new Error('Некорректная цена')
  await ProductPriceModel.findOneAndUpdate({ productId }, { $set: { priceRub: rub } }, { upsert: true, runValidators: true })
  applyPrice(productId, rub)
}
