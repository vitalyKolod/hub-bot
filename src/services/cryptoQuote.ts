import { getProduct } from '../config/products.js'
import { deviceTotalUsd } from './productPrice.service.js'

// Single source for the amount actually requested by the USDT payment screen.
// The existing checkout stores its crypto tariffs in legacy priceUsd fields.
export function cryptoQuote(enabled: boolean, productId: string, campaign?: { priceUsd: number }, quantity = 1) {
  if (!enabled || quantity < 1) return null
  if (campaign) return deviceTotalUsd(campaign.priceUsd, quantity)
  const product = getProduct(productId)
  return product?.priceUsd ?? null
}
