import { allowedFormats, needsRequest, requestedOnly } from '../../web/lib/request-formats.js'
import { activeStatuses, notifyRequest, sourceKey, variantsOf } from '../services/requestQueue.js'
import type { IncomingMessage } from 'node:http'
import { LibraryRequest, requestStatuses } from '../models/LibraryRequest.js'
import { packMatches } from './packMatches.js'
import { UserModel } from '../models/User.js'
import { safeLink } from '../services/contentLibrary.service.js'
import { WebError } from './client.js'
import { readJson } from './http.js'

export function requestLinks(value: unknown) {
  if (!Array.isArray(value) || !value.length || value.length > 50)
    throw new WebError('Добавь от 1 до 50 ссылок')
  const links = value.map((url, i) => {
    if (!safeLink(url) || !/^https:\/\/\S+$/i.test(url))
      throw new WebError('Проверь ссылку №' + (i + 1))
    const parsed = new URL(url)
    for (const key of [...parsed.searchParams.keys()]) if (/^utm_/i.test(key)) parsed.searchParams.delete(key)
    return parsed.href
  })
  return [...new Map(links.map(link => [link.replace(/\/$/, ''), link])).values()]
}

export const requestDomains: Record<string, string> = {
  'procontent.renewedvision.com': 'procontent',
  'storyloop.com': 'storyloops', 'churchmotiongraphics.com': 'cmg', 'procontent.com': 'procontent',
  'sundayscreens.com': 'sunday_screens', 'churchgoodsstudio.com': 'cgs',
}

function sourceOf(link: string) {
  const host = new URL(link).hostname.replace(/\.$/, '')
  const domain = Object.keys(requestDomains).find(d => host === d || host.endsWith('.' + d))
  return domain ? requestDomains[domain] : undefined
}

function requestTopic(link: string, topics: Record<string, string[]>, preferred?: string) {
  const product = sourceOf(link) ?? preferred
  return product && Object.hasOwn(topics, product) ? topics[product][0] : 'Футажи'
}

export function requestProduct(links: string[], topics: Record<string, string[]>, topic: string, preferred?: string) {
  const available = Object.keys(topics)
  if (!available.length) throw new WebError('В каталоге не настроена ни одна подписка')
  const matches = available.filter(id => topics[id].includes(topic))
  if (!matches.length) throw new WebError('Выбери доступную тему')
  const sources = new Set(links.map(sourceOf))
  for (const id of sources) {
    if (id && !available.includes(id)) throw new WebError('В каталоге нет подписки для этой ссылки')
    if (id && !matches.includes(id)) throw new WebError('Выбери другую тему для этих материалов')
  }
  if (sources.size > 1) return 'unassigned'
  const [source] = sources
  return source || (preferred && matches.includes(preferred) ? preferred : matches.length === 1 ? matches[0] : 'unassigned')
}

function comment(value: unknown) {
  if (typeof value !== 'string' || value.length > 1500) throw new WebError('Максимум 1500 символов')
  return value.trim()
}

// A legacy multi-link request remains its own task until it is processed.
const groupSource = { $cond: [
  { $eq: [{ $size: '$links' }, 1] },
  { $rtrim: { input: { $first: '$links' }, chars: '/' } }, '$_id',
] }

async function queuePage(filter: Record<string, unknown>, direction: 1 | -1, page: number, limit: number) {
  const order = { createdAt: direction, _id: direction }
  const groups = await LibraryRequest.aggregate<{ row: InstanceType<typeof LibraryRequest> }>([
    { $match: filter }, { $sort: order },
    { $group: { _id: { source: groupSource, status: { $cond: [{ $in: ['$status', activeStatuses] }, 'active', '$status'] } }, row: { $first: '$$ROOT' } } },
    { $sort: { 'row.createdAt': direction, 'row._id': direction } },
    ...(limit ? [{ $skip: page * limit }, { $limit: limit + 1 }] : []),
  ])
  return groups.map(g => g.row)
}

export async function libraryRequests(request: IncomingMessage, admin: boolean, uid: number,
  topics: Record<string, string[]>, id?: string, teamId = '', telegram?: import('grammy').Api) {
  const scope = admin ? {} : teamId ? { teamId } : { owner: uid, teamId: null }
  if (request.method === 'GET' && !id) {
    const params = new URL(request.url || '/', 'http://localhost').searchParams
    if (admin && params.has('summary')) {
      const [summary] = await LibraryRequest.aggregate([
        { $match: { status: 'new' } }, { $group: { _id: groupSource } }, { $count: 'fresh' },
      ])
      return { fresh: summary?.fresh ?? 0 }
    }
    const paged = params.has('page')
    const page = Number(params.get('page'))
    if (!Number.isSafeInteger(page) || page < 0 || page > 100000) throw new WebError('Проверь номер страницы')
    const filter: Record<string, unknown> = { ...scope }
    for (const key of ['status', 'product', 'topic']) {
      const value = params.get(key)
      if (value && value !== 'all') filter[key] = value
    }
    const q = params.get('q')?.trim().slice(0, 2048)
    if (q) {
      const escape = (text: string) => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
      const pattern = escape(q)
      const matches: Record<string, unknown>[] = ['links', 'note', 'reply', 'topic', 'product'].map(field => ({ [field]: pattern }))
      if (admin && q !== '@' && !q.includes('/')) {
        const name = escape(q.replace(/^@/, ''))
        const owners = await UserModel.find({ $or: [{username:name}, {fio:pattern}] }).select('telegramId').lean()
        matches.push({owner: { $in: owners.map(u => u.telegramId) }})
      }
      filter.$or = matches
    }
    const direction = params.get('sort') === 'old' ? 1 : -1
    const list = LibraryRequest.find(filter).sort({ createdAt: direction, _id: direction })
    const limit = 20
    if (paged) list.skip(page * limit).limit(limit + 1)
    const rows = admin ? await queuePage(filter, direction, page, paged ? limit : 0) : await list.lean()
    const more = paged && rows.length > limit
    if (more) rows.pop()
    // Search may match just one author. Count the whole group even in filtered results.
    const memberKey = (status: string, url: string) =>
      (status === 'new' || status === 'working' ? 'active' : status) + ':' + sourceKey(url)
    const members = new Map<string, Map<number, {note:string; formats:string[]}>>()
    const sources = rows.flatMap(r => r.links.length === 1 ? variantsOf(r.links[0]) : [])
    const packs = await packMatches([...new Set(sources)])
    const matched = new Map(packs.flatMap(pack => pack.links.map(link => [sourceKey(link), pack] as const)))
    const people = admin && sources.length ? await LibraryRequest.find({
      links: { $in: sources, $size: 1 },
    }).select('links status owner note formats').lean() : []
    for (const person of people) {
      const key = memberKey(person.status, person.links[0])
      if (!members.has(key)) members.set(key, new Map())
      const notes = members.get(key)!
      const prior = notes.get(person.owner)
      notes.set(person.owner, { note: [prior?.note, person.note].filter(Boolean).join('\n'),
        formats: [...new Set([...(prior?.formats ?? []), ...(person.formats ?? [])])] })
    }
    const users = admin || teamId ? await UserModel.find({ telegramId: { $in: [...new Set([...rows, ...people].map(r => r.owner))] } })
      .select('telegramId fio username').lean() : []
    const names = new Map(users.map(user => [user.telegramId, user.username ? '@' + user.username : user.fio]))
    const nameOf = (owner: number) => names.get(owner) || String(owner)
    const items = rows.map(row => {
      const pack = row.links.length === 1 ? matched.get(sourceKey(row.links[0])) : undefined
      const group = admin && row.links.length === 1 ? members.get(memberKey(row.status, row.links[0])) : undefined
      return {
        id: String(row._id),
        product: !admin && row.product === 'unassigned' && row.links.length === 1 ? sourceOf(row.links[0]) ?? row.product : row.product,
        topic: row.topic, links: row.links, note: row.note, formats: row.formats,
        packId: pack?.id ?? row.packId, available: pack?.formats, unavailable: pack?.unavailable,
        editable: row.owner === uid && row.status === 'new',
        status: row.status, reply: row.reply, version: row.updatedAt, createdAt: row.createdAt,
        author: admin || teamId ? nameOf(row.owner) : undefined,
        participants: group && Array.from(group, ([owner, details]) => ({ author: nameOf(owner), ...details })),
      }
    })
    return paged ? { items, more } : items
  }
  if (request.method !== 'POST' || (!id && admin)) throw new WebError('Недоступная операция', 405)
  const body = await readJson(request, 128 * 1024)
  const { product, topic, status, version } = body ?? {}
  if (typeof topic !== 'string') throw new WebError('Выбери тему')
  if (admin) {
    const choices = product === 'unassigned' ? Object.values(topics).flat()
      : typeof product === 'string' && Object.hasOwn(topics, product) ? topics[product] : []
    if (!choices.includes(topic)) throw new WebError('Выбери доступную тему')
    if (!requestStatuses.includes(status) || status === 'done') throw new WebError('Готовность определяется при отправке пака')
    if (status === 'declined' && !comment(body.reply)) throw new WebError('Укажи причину отклонения')
  }
  const links = admin ? [] : requestLinks(body.links)
  function candidate(url: string) {
    const selected = topic || requestTopic(url, topics, product)
    const service = requestProduct([url], topics, selected, product)
    const values: unknown = body.byLink?.[url] ?? body.formats?.[sourceOf(url) ?? product ?? 'unassigned'] ?? []
    const allowed = allowedFormats(service)
    if (!Array.isArray(values) || values.length > allowed.length || values.some(value => !allowed.includes(value)))
      throw new WebError('Проверь формат для этой подписки')
    return { product: service, topic: selected, links: [url], formats: allowed.filter(value => values.includes(value)) }
  }
  if (!id && !admin) {
    const note = comment(body.note)
    const candidates = links.map(candidate)
    const variants = links.flatMap(variantsOf)
    const [existing, active] = await Promise.all([
      packMatches(links),
      LibraryRequest.find({ status: { $in: activeStatuses }, links: { $in: variants } }).select('links owner teamId status formats').lean(),
    ])
    const availableByLink = new Map(existing.flatMap(pack => pack.links.map(url => [url, pack] as const)))
    const needed = candidates.filter(row => {
      const pack = availableByLink.get(row.links[0])
      row.formats = requestedOnly(row.formats, pack)
      return !pack || row.formats.length > 0
    })
    const fresh = needed.filter(row => {
      const own = active.filter(r => (teamId ? r.teamId === teamId : !r.teamId && r.owner === uid) && r.links.some(url => sourceKey(url) === sourceKey(row.links[0])))
      return !own.length || needsRequest(row.formats, own.flatMap(r => r.formats ?? []))
    })
    const working = new Set(active.filter(r => r.status === 'working' && r.links.length === 1).map(r => sourceKey(r.links[0])))
    const created = fresh.length ? await LibraryRequest.insertMany(fresh.map(row => ({
      ...row, owner: uid, teamId: teamId || undefined, note, packId: availableByLink.get(row.links[0])?.id,
      status: working.has(sourceKey(row.links[0])) ? 'working' : 'new',
    }))) : []
    const available = links.length - needed.length
    return { id: created[0]?.id, created: created.length, available, pending: links.length - created.length - available }
  }
  const update = admin ? undefined : candidate(links[0])
  let joining = false
  let packId: string | null = null
  if (update) {
    if (links.length !== 1) throw new WebError('Для дополнительных ссылок создай новый запрос')
    const [existing] = await packMatches(links)
    packId = existing?.id ?? null
    update.formats = requestedOnly(update.formats, existing)
    if (!needsRequest(update.formats, existing?.formats)) throw new WebError('Этот пак уже в библиотеке', 409)
    const others = await LibraryRequest.find({
      links: { $in: variantsOf(links[0]) }, status: { $in: activeStatuses }, _id: { $ne: id },
    }).select('owner teamId status links formats').lean()
    const own = others.filter(row => teamId ? row.teamId === teamId : !row.teamId && row.owner === uid)
    if (own.length && !needsRequest(update.formats, own.flatMap(row => row.formats ?? []))) throw new WebError('Эта ссылка уже есть в твоих запросах')
    joining = others.some(row => row.status === 'working' && row.links.length === 1)
  }
  const fields = admin
    ? { topic, status, reply: comment(body.reply) }
    : { ...update, packId, note: comment(body.note), ...(joining ? { status: 'working' } : {}) }
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw new WebError('Обнови запрос')
  const previous = await LibraryRequest.findOneAndUpdate({
    _id: id, updatedAt: new Date(version), ...scope, ...(admin ? { product, status: { $in: activeStatuses } } : { owner: uid, status: 'new' }),
  }, { $set: fields })
  if (!previous) throw new WebError('Запрос уже изменился. Открой его заново', 409)
  if (admin) {
    const related = previous.links.length === 1 ? await LibraryRequest.find({
      _id: { $ne: previous._id }, links: { $in: variantsOf(previous.links[0]), $size: 1 }, status: { $in: activeStatuses },
    }).lean() : []
    const affected = [previous.owner]
    for (const row of related) {
      const result = await LibraryRequest.updateOne({ _id: row._id, updatedAt: row.updatedAt },
        { $set: { status, reply: fields.reply } })
      if (result.modifiedCount) affected.push(row.owner)
    }
    if (status === 'declined') for (const owner of new Set(affected))
      await notifyRequest(String(previous._id), owner, 'Запрос отклонён', previous.links[0] + '\n' + fields.reply, previous.packId ?? undefined, telegram)
  }
  return { id }
}
