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

let renewalUsd = 45
export const packages = [5, 10, 15, 25, 50, 100]
export const campusLabels: Record<string, string> = {
  cloud: 'Cloud Editor · место',
  ...Object.fromEntries(packages.map(gb => ['storage' + gb, 'Хранилище · ' + gb + ' ГБ'])),
}
export const isCampusAddon = (id: string) => Object.hasOwn(campusLabels, id)
export const isDollarPrice = (id: string) => id === 'propresenter' || isCampusAddon(id)
export const campusPrices: Record<string, number> = {
  cloud: 2250,
  ...Object.fromEntries(packages.map(gb => ['storage' + gb, gb * 100])),
}
export function packagePrice(gb: number) {
  if (!packages.includes(gb)) throw new Error('Выбери пакет из списка')
  return campusPrices['storage' + gb]
}
export function campaignRate(campaign: { priceRub: number; priceUsd: number; personalCents?: Map<string, number> | null }, team: string) {
  const cents = campaign.personalCents?.get(team)
  return cents == null ? { priceUsd: campaign.priceUsd, priceRub: campaign.priceRub } : { priceUsd: cents / 100, priceRub: cents }
}

export function streamPrices(stream?: Partial<Record<StreamPriceField, number | null>> | null) {
  const renewal = stream?.renewalUsd ?? renewalUsd
  return {
    connectionUsd: stream?.connectionUsd ?? PRODUCTS.propresenter.priceUsd!,
    renewalUsd: renewal,
    renewalRub: Math.round(renewal * RUB_PER_USD),
  }
}

export function deviceTotalUsd(usd: number, quantity: number) {
  return Math.round(usd * 100) * quantity / 100
}

export async function renewalRates(streams: { flowNumber: number; renewalUsd?: number | null; personalCents?: Map<string, number> | null }[], team = '') {
  const rates = new Map(streams.map(stream => [stream.flowNumber, (stream.personalCents?.get(team) ?? Math.round(streamPrices(stream).renewalUsd * 100)) / 100]))
  if (!rates.size) return rates
  const campaigns = await ProPresenterRenewalCampaignModel.find({
    flowNumber: { $in: [...rates.keys()] }, status: 'active', billingMode: 'device',
  }).select('flowNumber priceUsd personalCents').lean()
  for (const campaign of campaigns) {
    const prices = campaign.personalCents as unknown as Record<string, number> | undefined
    const personal = prices?.[team]
    rates.set(campaign.flowNumber, personal == null ? campaign.priceUsd : personal / 100)
  }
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
  if (productId.startsWith('campus.')) {
    const id = productId.slice(7)
    if (isCampusAddon(id)) campusPrices[id] = rub
    return
  }
  if (productId === 'propresenter.renewalUsd') { renewalUsd = priceUsd(rub); return }
  if (productId === 'propresenter.connectionUsd') { PRODUCTS.propresenter.priceUsd = priceUsd(rub); return }
  const product = PRODUCTS[productId]
  if (!product) return
  product.priceRub = rub
  product.priceUsd = priceUsd(rub)
}

export async function refreshProductPrices() {
  const records = await ProductPriceModel.find({}).lean()
  // The legacy per-GB rate only supplies defaults for packages without a saved price.
  const legacy = records.find(record => record.productId === 'campus.storage')?.priceRub ?? 100
  for (const gb of packages) campusPrices['storage' + gb] = gb * legacy
  for (const record of records) applyPrice(record.productId, record.priceRub)
}

export async function setProductPrice(productId: string, rub: number) {
  if (isCampusAddon(productId)) {
    if (!Number.isSafeInteger(rub) || rub <= 0) throw new Error('Некорректная цена')
    const key = 'campus.' + productId
    await ProductPriceModel.findOneAndUpdate({ productId: key }, { $set: { priceRub: rub } }, { upsert: true, runValidators: true })
    applyPrice(key, rub)
    return
  }
  const product = PRODUCTS[productId]
  if (!product || product.priceRub === null || !product.cartable) throw new Error('Цена этой подписки недоступна для редактирования')
  if (!Number.isSafeInteger(rub) || rub <= 0) throw new Error('Некорректная цена')
  await ProductPriceModel.findOneAndUpdate({ productId }, { $set: { priceRub: rub } }, { upsert: true, runValidators: true })
  applyPrice(productId, rub)
}
