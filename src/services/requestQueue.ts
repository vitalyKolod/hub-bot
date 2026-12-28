import type { Api } from 'grammy'
import { resolution, packAvailability, unavailableReason } from '../../web/lib/request-formats.js'
import { libraryVisible } from './libraryGroups.js'
import { personalNotice } from './hubNotice.js'
import { LibraryRequest } from '../models/LibraryRequest.js'

export function sourceKey(url: string) {
  const parsed = new URL(url)
  for (const key of [...parsed.searchParams.keys()]) if (/^utm_/i.test(key)) parsed.searchParams.delete(key)
  return parsed.href.replace(/\/$/, '')
}

export function variantsOf(url: string) {
  const key = sourceKey(url)
  return [key, key + '/']
}

export const activeStatuses = ['new', 'working'] as const

export async function notifyRequest(id: string, owner: number, title: string, text: string, packId?: string, api?: Api) {
  const href = packId ? '/library?pack=' + packId : '/library?requests=1'
  await personalNotice('library:' + id, [owner], title, text, href)
    .catch(() => console.warn('Pack notice unavailable'))
  if (!api) return
  const origin = process.env.HUB_WEB_ORIGIN || process.env.MINI_APP_URL
  const url = origin?.startsWith('https://') ? new URL(href, origin).href : undefined
  await api.sendMessage(owner, title + '\n' + text, url ? {
    reply_markup: { inline_keyboard: [[{ text: packId ? 'Открыть пак' : 'Открыть запросы', url }]] },
  } : {}).catch(() => console.warn('Telegram pack notice unavailable'))
}

type Pack = { formats?: string[] | null; unavailable?: string[]; product?: string | null; links: { label?: string | null; url?: string | null }[] }

export async function completeRequests(packId: string, title: string, pack: Pack, api?: Api) {
  const sources = pack.links.flatMap(({label, url}) =>
    /^(источник|source)$/i.test(label?.trim() ?? '') && url && URL.canParse(url) ? variantsOf(url) : [])
  if (!sources.length || !pack.links.some(l => l.url && !/^(источник|source)$/i.test(l.label?.trim() ?? ''))) return
  const available = packAvailability(pack)
  const rows = await LibraryRequest.find({ links: { $in: sources, $size: 1 }, status: { $in: activeStatuses } }).lean()
  if (!rows.length) return
  const visible = await libraryVisible()
  for (const row of rows) {
    const values = row.formats ?? []
    const status = resolution(values, available)
    const missing = values.filter(v => available.unavailable.includes(v))
    const ready = values.filter(v => available.formats.includes(v))
    const reply = [status === 'declined' && unavailableReason, ready.length && 'Доступно: ' + ready.join(', '), missing.length && 'Нет у автора: ' + missing.join(', ')].filter(Boolean).join('\n')
    if (status === 'working' && row.status === status && row.packId === packId && row.reply === reply) continue
    const result = await LibraryRequest.updateOne({ _id: row._id, updatedAt: row.updatedAt, status: row.status },
      { $set: { status, packId, reply } })
    if (!result.modifiedCount || !visible || status === 'working') continue
    await notifyRequest(String(row._id), row.owner, status === 'declined' ? 'Запрос отклонён' :
      missing.length ? 'Пак дополнен' : 'Пак готов', [title, reply].filter(Boolean).join('\n'), packId, api)
  }
}
