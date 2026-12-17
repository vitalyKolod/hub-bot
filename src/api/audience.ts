import type { Audience, AudienceOptions } from '../../web/lib/announcement.js'
import { PRODUCTS } from '../config/products.js'
import { TeamModel } from '../models/Team.js'
import { ProPresenterStreamModel } from '../models/ProPresenterStream.js'
import { Yandex360MemberModel, Yandex360StreamModel } from '../models/Yandex360.js'
import { UserModel } from '../models/User.js'
import { WebError } from './client.js'

const products = Object.values(PRODUCTS)
  .filter(p => p.cartable || ['propresenter','yandex_360'].includes(p.id))
  .map(({ id, name, cartable }) => ({ id, name, content: cartable }))

export async function audienceOptions(): Promise<AudienceOptions> {
  const [pro, ya] = await Promise.all([
    ProPresenterStreamModel.find().select('flowNumber').sort({ flowNumber: 1 }).lean(),
    Yandex360StreamModel.find().select('name').sort({ name: 1 }).lean(),
  ])
  return { products, streams: {
    propresenter: pro.map(p => ({ id: String(p.flowNumber), name: 'Поток №' + p.flowNumber })),
    yandex_360: ya.map(p => ({ id: String(p._id), name: p.name })),
  } }
}

export function matchesProducts(active: Set<string>, rule: Extract<Audience, { products: string[] }>) {
  if (rule.mode === 'only' && active.size !== 1) return false
  return rule.mode === 'all' ? rule.products.every(id => active.has(id)) : rule.products.some(id => active.has(id))
}

export async function resolveAudience(rule: Audience) {
  if (rule?.mode === 'everyone') return null
  const invalid = new WebError('Выбери получателей рассылки')
  if (rule?.mode === 'stream') {
    if (!['propresenter','yandex_360'].includes(rule.service) ||
        !(await audienceOptions()).streams[rule.service].some(s => s.id === rule.stream)) throw invalid
  } else if (!rule || !['any','only','all'].includes(rule.mode) || !Array.isArray(rule.products) ||
    !rule.products.length || !rule.products.every(id => products.some(p => p.id === id))) throw invalid

  const now = new Date()
  const byUser = new Map<number, Set<string>>()
  function add(uid: number, product: string) {
    const set = byUser.get(uid) ?? new Set<string>()
    set.add(product)
    byUser.set(uid, set)
  }
  if (rule.mode !== 'stream' || rule.service === 'propresenter') {
    const teams = TeamModel.find(rule.mode === 'stream'
      ? { 'subscriptions.propresenter.meta.flowNumber': Number(rule.stream) } : {})
      .select('ownerId members subscriptions').lean().cursor()
    for await (const team of teams) {
      const ids = [team.ownerId, ...team.members.filter(m => m.status === 'active').map(m => m.telegramId)]
      for (const { id } of products) {
        if (id === 'yandex_360' || (rule.mode === 'stream' && id !== 'propresenter')) continue
        const sub = team.subscriptions?.[id]
        if (sub?.status === 'active' && (!sub.expiresAt || sub.expiresAt > now))
          ids.forEach(uid => add(uid, id))
      }
    }
  }
  if (rule.mode !== 'stream' || rule.service === 'yandex_360') {
    const streams = rule.mode === 'stream' ? [rule.stream] :
      await Yandex360StreamModel.distinct('_id', { status: 'active', $or: [{ endsAt: null }, { endsAt: { $gt: now } }] })
    const ids = await Yandex360MemberModel.distinct('telegramId', { streamId: { $in: streams.map(String) } })
    for (const uid of ids) if (uid) add(uid, 'yandex_360')
  }
  const candidates = [...byUser].filter(([, set]) => rule.mode === 'stream' || matchesProducts(set, rule)).map(([uid]) => uid)
  return UserModel.distinct('telegramId', { reg: 'done', telegramId: { $in: candidates } })
}
