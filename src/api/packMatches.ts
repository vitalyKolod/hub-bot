import { allowedFormats } from '../../web/lib/request-formats.js'
import { ContentPack } from '../models/ContentPack.js'
import { packProducts, safeLink } from '../services/contentLibrary.service.js'
import { sourceKey } from '../services/requestQueue.js'
import { WebError } from './client.js'

type Link = { label?: string | null; url?: string | null }

export function sources(links: Link[]) {
  return links.flatMap(({label, url}) => /^(источник|source)$/i.test(label?.trim() ?? '') &&
    url && safeLink(url) ? [sourceKey(url)] : [])
}

export async function packMatches(urls: string[], admin = false, title = '', exclude?: string) {
  const keys = new Set(urls.map(sourceKey))
  // Legacy packs can store tracking parameters. Narrow by indexed URL prefix,
  // then compare the complete normalized source, retaining meaningful parameters.
  const paths = new Set([...keys].map(key => key.split(/[?#]/)[0].replace(/\/$/, '')))
  const prefixes = [...paths].map(path => new RegExp('^' + path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:[/?#]|$)'))
  const clauses = [
    ...(prefixes.length ? [{ 'links.url': { $in: prefixes } }] : []),
    ...(admin && title ? [{ title }] : []),
  ]
  if (!clauses.length) return []
  const rows = await ContentPack.find({
    draft: { $ne: true },
    ...(!admin ? { published: true, product: { $in: packProducts.map(p => p.id) } } : {}),
    ...(admin && exclude ? { _id: { $ne: exclude } } : {}),
    $or: clauses,
  }).select('title links published product').lean()
  return rows.flatMap(row => {
    const matches = new Set(sources(row.links))
    const links = urls.filter(url => matches.has(sourceKey(url)))
    const sameTitle = !!(admin && title && row.title === title)
    const labels = row.links.map(link => link.label?.trim().toLowerCase())
    const formats = allowedFormats(row.product ?? '').filter(value => labels.includes(value.toLowerCase()))
    return links.length || sameTitle ? [{ id: String(row._id), title: row.title, links, formats, sameTitle, published: row.published }] : []
  })
}

export async function publicationKeys(title: string, links: Link[], exclude?: string) {
  const keys = sources(links)
  const [match] = await packMatches(keys, true, title, exclude)
  if (match) throw new WebError('В библиотеке уже есть пак «' + match.title + '» с таким ' +
    (match.links.length ? 'источником' : 'названием'), 409)
  return [...(title ? ['title:' + title] : []), ...keys]
}
