import { cryptoQuote } from '../services/cryptoQuote.js'
import { renewalQuote } from '../services/renewalQuote.js'
import { compareSubscriptions, getProduct } from '../config/products.js'
import { renewalRates } from '../services/productPrice.service.js'
import { propData } from '../services/teamFlows.js'
import { getLatestPaymentStatesForTeam } from '../services/payment.service.js'
import { CartModel } from '../models/Cart.js'

export function serializeUser(user: any) {
  return {
    username: user.username || null,
    fio: user.fio || null,
    city: user.city || null,
    church: user.church || null,
    registrationStatus: user.reg,
  }
}

export function serializeSubscription(productId: string, subscription: any) {
  const expiresAt = subscription?.expiresAt ? new Date(subscription.expiresAt) : null
  const daysLeft = expiresAt ? Math.max(0, Math.ceil((expiresAt.getTime() - Date.now()) / 86_400_000)) : null
  return {
    productId,
    productName: getProduct(productId)?.name || productId,
    status:
      subscription?.status === 'active' && (!expiresAt || !daysLeft)
        ? 'expired'
        : subscription?.status || 'none',
    expiresAt: expiresAt?.toISOString() || null,
    daysLeft,
    renewalPending: false,
    // Credentials and chat links are deliberately excluded from collection responses.
    flowNumber: Number(subscription?.meta?.flowNumber) || null,
  }
}

export function serializeTeam(team: any, viewerTelegramId: number, profiles: Map<number, any> = new Map()) {
  const subscriptions = [...(team.subscriptions?.entries?.() || [])].map(([productId, subscription]) =>
    serializeSubscription(productId, subscription),
  )
  return {
    id: team._id.toString(),
    name: team.name,
    church: profiles.get(team.ownerId)?.church || null,
    city: profiles.get(team.ownerId)?.city || null,
    viewerRole: team.ownerId === viewerTelegramId ? 'owner' : 'member',
    membersCount: team.members.length,
    members: team.members.map((member: any) => ({
      telegramId: member.telegramId,
      name:
        profiles.get(member.telegramId)?.fio || profiles.get(member.telegramId)?.username || 'Участник ХАБ',
      username: profiles.get(member.telegramId)?.username || null,
      role: member.role,
      status: member.status,
    })),
    subscriptions,
    createdAt: team.createdAt,
    updatedAt: team.updatedAt,
  }
}

export function serializePayment(payment: any) {
  return {
    id: payment._id.toString(),
    userId: payment.userId,
    teamId: payment.teamId,
    productId: payment.productId,
    productName: getProduct(payment.productId)?.name || payment.productId,
    amount: payment.amount,
    currency: payment.currency,
    paymentMethod: payment.paymentMethod,
    renewal: Boolean(payment.renewalCampaignId),
    operation: payment.operation,
    status: payment.status,
    receipt: payment.receipt
      ? {
          type: payment.receipt.type,
          fileName: payment.receipt.fileName || null,
          mimeType: payment.receipt.mimeType || null,
        }
      : null,
    createdAt: payment.createdAt,
    updatedAt: payment.updatedAt,
    acceptedAt: payment.acceptedAt || null,
    rejectedAt: payment.rejectedAt || null,
    adminId: payment.adminId || null,
    rejectionReason: payment.rejectionReason || null,
    rejectedBy: payment.rejectedBy || null,
  }
}

export function serializeSupportTicket(ticket: any) {
  return {
    id: ticket._id.toString(),
    status: ticket.status,
    category: ticket.metadata?.category,
    productId: ticket.metadata?.productIds?.[0],
    subcategory: ticket.metadata?.subcategory,
    closedBy: ticket.closedBy || null,
    closedAt: ticket.closedAt || null,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  }
}

export function serializeSupportMessage(message: any) {
  return {
    id: message._id.toString(),
    conversationId: message.ticketId.toString(),
    replyTo: message.replyTo?.toString(),
    reactions: message.reactions,
    readAt: message.readAt || null,
    senderType: message.senderType,
    senderId: message.senderId || null,
    text: message.text || null,
    attachments: message.attachments.map((a: any) => ({
      type: a.type,
      fileName: a.fileName || null,
      mimeType: a.mimeType || null,
    })),
    createdAt: message.createdAt,
  }
}

export async function teamOverview(team: any, viewer: number, profiles: Map<number, any>, crypto = false) {
  const view = serializeTeam(team, viewer, profiles)
  const [flows, payments, cart] = await Promise.all([
    propData(view.id, team.subscriptions.get('propresenter')),
    getLatestPaymentStatesForTeam(view.id),
    team.ownerId === viewer ? CartModel.findOne({ teamId: view.id }) : null,
  ])
  const ratesByFlow = await renewalRates(flows.streams)
  const subs = new Map(view.subscriptions.map((sub) => [sub.productId, sub]))
  if (flows.nextExpiry)
    subs.set(
      'propresenter',
      serializeSubscription('propresenter', {
        status: 'active',
        expiresAt: flows.nextExpiry,
        meta: team.subscriptions.get('propresenter')?.meta,
      }),
    )
  const seen = new Set<string>()
  for (const payment of payments) {
    if (seen.has(payment.productId) || payment.productId === 'add_member') continue
    seen.add(payment.productId)
    const current = subs.get(payment.productId)
    if (current?.status === 'active') {
      if (payment.operation === 'renewal' && ['pending', 'processing'].includes(payment.status))
        current.renewalPending = true
      continue
    }
    if (['pending', 'processing', 'rejected'].includes(payment.status))
      subs.set(
        payment.productId,
        serializeSubscription(payment.productId, {
          status: payment.status === 'rejected' ? 'rejected' : 'pending',
        }),
      )
  }
  return {
    ...view,
    subscriptions: (await Promise.all([...subs.values()].map(async item => {
      const sub = {
        ...item,
        quote: item.status === 'active' && item.expiresAt
          ? await renewalQuote(view.id, item.productId, item.expiresAt, flows, crypto) : undefined,
        renewalDeclined: item.status === 'active' && !!item.expiresAt &&
          team.renewalDeclines?.get(item.productId)?.toISOString() === item.expiresAt,
      }
      if (sub.productId !== 'propresenter' || sub.status !== 'active') return sub
      const rates = flows.streams.filter(stream => {
        const expires = flows.expiryByFlow.get(stream.flowNumber)
        // Closing enrollment does not cancel paid access for existing teams.
        return expires && expires.getTime() > Date.now()
      }).map(stream => {
        const usd = ratesByFlow.get(stream.flowNumber)!
        return { flow: stream.flowNumber, usd, usdt: cryptoQuote(crypto, 'propresenter', { priceUsd: usd }) }
      })
      return { ...sub, renewalPrices: rates }
    })))
      .filter((s) => s.status !== 'none')
      .sort((a, b) => compareSubscriptions(a.productId, b.productId)),
    cart:
      cart?.items
        .filter((i) => i.status === 'pending')
        .map((i) => ({ id: i._id.toString(), product: i.product })) || [],
  }
}
