import { cryptoQuote } from './cryptoQuote.js'
import { getProduct } from '../config/products.js'
import { ProPresenterRenewalSeatModel } from '../models/ProPresenterRenewal.js'
import { getPayableRenewalForFlow } from './proPresenterRenewal.service.js'
import { streamPrices } from './productPrice.service.js'
import type { propData } from './teamFlows.js'

type Flows = Awaited<ReturnType<typeof propData>>

export async function renewalQuote(teamId: string, productId: string, expiry: string, flows: Flows, crypto: boolean) {
  if (productId !== 'propresenter') {
    const product = getProduct(productId)
    if (!product?.cartable) return
    // The crypto checkout explicitly quotes this configured amount in USDT.
    return [{ quantity: 1, rub: product.priceRub, usdt: cryptoQuote(crypto, productId),
      opens: new Date(Date.parse(expiry) - 14 * 86400000).toISOString(), flow: null }]
  }
  const due = flows.streams.filter(s => flows.expiryByFlow.get(s.flowNumber)?.toISOString().slice(0,10) === expiry.slice(0,10))
  return Promise.all(due.map(async stream => {
    const flow = stream.flowNumber
    const rates = streamPrices(stream)
    const campaign = await getPayableRenewalForFlow(flow)
    const devices = flows.devices.filter(d => d.flowNumber === flow && (!d.paidThrough || d.paidThrough.toISOString().slice(0,10) === expiry.slice(0,10)))
    if (campaign?.billingMode === 'device' && campaign.cycleEndsAt.toISOString().slice(0,10) === expiry.slice(0,10)) {
      const seat = await ProPresenterRenewalSeatModel.findOne({ campaignId: campaign._id, teamId }).lean()
      const available = seat?.devices.filter(d => d.active !== false && d.paymentStatus === 'none' && d.deviceId && devices.some(item => String(item._id) === d.deviceId)) ?? []
      const quantity = available.filter(d => d.vote === 'yes').length
      return { flow, quantity, rub: quantity ? campaign.priceRub * quantity : null,
        usdt: cryptoQuote(crypto, productId, campaign, quantity),
        opens: available.length && seat?.paymentStatus === 'none' ? campaign.startedAt?.toISOString() ?? campaign.createdAt.toISOString() : null }
    }
    return { flow, quantity: devices.length, rub: devices.length ? rates.renewalRub * devices.length : null,
      usdt: null, opens: null }
  }))
}
