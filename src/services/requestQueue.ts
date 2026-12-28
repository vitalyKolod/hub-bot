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

export async function completeRequests(packId: string, title: string, links: { label?: string | null; url?: string | null }[]) {
  const sources = links.flatMap(({label, url}) =>
    /^(источник|source)$/i.test(label?.trim() ?? '') && url && URL.canParse(url) ? variantsOf(url) : [])
  if (!sources.length) return
  // Older requests can contain unrelated links. A single publication cannot close the entire batch.
  // An edit to a published pack may only change its cover. An additional request
  // needs matching download labels or explicit confirmation by the administrator.
  const labels = links.flatMap(link => link.url && link.label ? [link.label.trim()] : [])
  const result = await LibraryRequest.updateMany({
    $or: [{ packId: null }, { $expr: { $setIsSubset: [{ $ifNull: ['$formats', []] }, { $literal: labels }] } }],
    links: { $in: sources, $size: 1 }, status: { $in: activeStatuses },
  }, { $set: { status: 'done', packId } })
  if (!result.modifiedCount || !await libraryVisible()) return
  const owners = await LibraryRequest.distinct('owner', { packId, status: 'done' })
  await personalNotice('pack:' + packId, owners, 'Пак готов', title || 'Открыть пак', '/library?pack=' + packId)
    .catch(() => console.warn('Pack notice unavailable'))
}
