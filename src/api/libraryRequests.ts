import type { IncomingMessage } from 'node:http'
import { LibraryRequest, requestStatuses } from '../models/LibraryRequest.js'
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
    return new URL(url).href
  })
  return [...new Set(links)]
}

function comment(value: unknown) {
  if (typeof value !== 'string' || value.length > 1500) throw new WebError('Максимум 1500 символов')
  return value.trim()
}

export async function libraryRequests(request: IncomingMessage, admin: boolean, uid: number,
  topics: Record<string, string[]>, id?: string) {
  const scope = admin ? {} : { owner: uid }
  if (request.method === 'GET' && !id) {
    const rows = await LibraryRequest.find(scope).sort({ createdAt: -1 }).lean()
    const users = admin ? await UserModel.find({ telegramId: { $in: [...new Set(rows.map(r => r.owner))] } })
      .select('telegramId fio username').lean() : []
    const names = new Map(users.map(user => [user.telegramId, user.username ? '@' + user.username : user.fio]))
    return rows.map(row => ({
      id: String(row._id), product: row.product, topic: row.topic, links: row.links, note: row.note,
      status: row.status, reply: row.reply, version: row.updatedAt, createdAt: row.createdAt,
      author: admin ? names.get(row.owner) || String(row.owner) : undefined,
    }))
  }
  if (request.method !== 'POST' || (!id && admin)) throw new WebError('Недоступная операция', 405)
  const body = await readJson(request, 128 * 1024)
  const { product, topic, status, version } = body ?? {}
  if (typeof product !== 'string' || !Object.hasOwn(topics, product)) throw new WebError('Подписка недоступна',403)
  if (typeof topic !== 'string' || !topics[product].includes(topic)) throw new WebError('Выбери тему этой подписки')
  if (admin && !requestStatuses.includes(status)) throw new WebError('Выбери статус')
  const fields = admin
    ? { topic, status, reply: comment(body.reply) }
    : { product, topic, links: requestLinks(body.links), note: comment(body.note) }
  if (!id) {
    const created = await LibraryRequest.create({ ...fields, owner: uid })
    return { id: String(created._id) }
  }
  if (typeof version !== 'string' || !Number.isFinite(Date.parse(version))) throw new WebError('Обнови запрос')
  const result = await LibraryRequest.updateOne({
    _id: id, updatedAt: new Date(version), ...scope, ...(admin ? { product } : { status: 'new' }),
  }, { $set: fields })
  if (!result.matchedCount) throw new WebError('Запрос уже изменился. Открой его заново', 409)
  return { id }
}
