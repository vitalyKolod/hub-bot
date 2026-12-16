import { libraryRequests } from './libraryRequests.js'
import { deliverPack } from './libraryDelivery.js'
import { libraryGroups, saveGroups } from '../services/libraryGroups.js'
import mongoose, { type PipelineStage } from 'mongoose'
import { pipeline } from 'node:stream/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Api } from 'grammy'
import { ContentPack } from '../models/ContentPack.js'
import { UserModel } from '../models/User.js'
import { getUserTeams } from '../services/team.service.js'
import { packCategories, packProducts, safeLink } from '../services/contentLibrary.service.js'
import { isTeamMember } from './auth/teamAccess.js'
import { WebError } from './client.js'
import { readJson, sendJson } from './http.js'
import { chunkUploads } from './supportUploads.js'
import { streamFile } from './workflows.js'

function storage() {
  return new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: 'packPreviews' })
}

function detect(bytes: Buffer) {
  const magic = bytes.subarray(0, 8).toString('hex')
  if (magic.startsWith('ffd8ff')) return 'image/jpeg'
  if (magic === '89504e470d0a1a0a') return 'image/png'
  if (/^47494638(37|39)61/.test(magic)) return 'image/gif'
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (magic.startsWith('1a45dfa3') && bytes.subarray(0, 64).includes('webm')) return 'video/webm'
  if (magic.endsWith('66747970')) return 'video/mp4'
  throw new WebError('Выбери GIF, JPG, PNG или MP4')
}

export async function allowedProducts(uid: number) {
  const teams = await getUserTeams(uid)
  return packProducts.filter(({ id }) => teams.some(team => {
    const sub = team.subscriptions.get(id)
    return isTeamMember(team, uid) && sub?.status === 'active' && sub.expiresAt && sub.expiresAt.getTime() > Date.now()
  }))
}

async function saveCounts(ids: string[]) {
  if (!ids.length) return new Map<string, number>()
  const counts = await UserModel.aggregate<{ _id: string; total: number }>([
    { $match: { favoritePacks: { $in: ids } } },
    { $project: { packs: { $setIntersection: ['$favoritePacks', ids] } } },
    { $unwind: '$packs' },
    { $group: { _id: '$packs', total: { $sum: 1 } } },
  ])
  return new Map(counts.map(row => [row._id, row.total]))
}

export function libraryRoutes(telegram: Api) {
  const uploads = chunkUploads(50 * 1024 * 1024, 3)
  return async (request: IncomingMessage, response: ServerResponse, path: string, uid: number, favorites: string[] = []) => {
    const admin = path.startsWith('/api/admin/')
    const route = path.slice(admin ? '/api/admin/library'.length : '/api/library'.length)
    const post = request.method === 'POST'
    const ok = (data: unknown) => sendJson(response, 200, { data })
    const part = route.match(/^\/uploads\/([a-f0-9-]{36})\/(\d|1[0-6])$/)
    if (admin && part && post) {
      await uploads.receive(uid, part[1], Number(part[2]), request)
      return ok({ ok: true })
    }
    if (admin && post && route === '/groups') {
      if (!await saveGroups((await readJson(request))?.groups)) throw new WebError('Проверь названия, ID и дубли групп или тем')
      return ok({ ok: true })
    }
    const delivery = route.match(/^\/([a-f0-9]{24})\/deliver$/)
    if (admin && post && delivery) {
      await deliverPack(telegram, delivery[1], (await readJson(request))?.version)
      return ok({ ok: true })
    }
    const edit = route.match(/^\/([a-f0-9]{24})\/(edit|discard)$/)
    if (admin && post && (!route || edit)) {
      const body = await readJson(request) ?? {}
      const previous = edit ? await ContentPack.findById(edit[1]).lean() : null
      if (edit && (!previous || previous.updatedAt.toISOString() !== body.version))
        throw new WebError('Пак изменился. Открой его заново', 409)
      const bucket = storage()
      if (previous && edit?.[2] === 'discard') {
        const removed = await ContentPack.deleteOne({ _id: previous._id, sending: { $ne: true }, draft: true, updatedAt: previous.updatedAt })
        if (!removed.deletedCount) throw new WebError('Можно удалить только актуальный черновик')
        if (previous.preview) await bucket.delete(previous.preview)
        return ok({ ok: true })
      }
      const { title, product, topic, categories, links, file } = body
      const draft = !previous || !!previous.draft
      const group = (await libraryGroups()).find(g => g.product === product)
      if (typeof title !== 'string' || title.length > 100 || typeof topic !== 'string' ||
          (!draft && (!title.trim() || !product || !topic)) || (product !== '' && !group) ||
          (topic && !group?.topics.some(t => t.name === topic))) throw new WebError('Проверь название, группу и тему')
      if (!Array.isArray(categories) || (!draft && !categories.length) || categories.length !== new Set(categories).size ||
          !categories.every(c => packCategories.includes(c))) throw new WebError('Проверь категории')
      if (!Array.isArray(links) || (!draft && !links.length) || links.length > 8 ||
          !links.every(l => typeof l?.label === 'string' && l.label.length <= 60 &&
            typeof l.url === 'string' && l.url.length <= 2048 && (draft || (l.label.trim() && safeLink(l.url)))) ||
          (!draft && new Set(links.map(l => l.url.trim())).size !== links.length))
        throw new WebError('Укажи подпись и полную HTTPS-ссылку')
      let mime = previous?.mime ?? ''
      let preview = previous?.preview
      if (file) {
        const bytes = uploads.take(uid, file)
        mime = detect(bytes)
        const stream = bucket.openUploadStream('preview', { metadata: { mime } })
        await pipeline([bytes], stream)
        preview = stream.id
      }
      if (!draft && !mime) throw new WebError('Добавь обложку')
      const fields = { product, topic, title: title.trim(), categories, mime, preview, draft, manual: true,
        published: !draft && (!previous || previous.draft || previous.published),
        links: links.map(({ label, url }: { label: string; url: string }) => ({ label: label.trim(), url: url.trim() })) }
      let id
      try {
        if (previous) {
          const result = await ContentPack.updateOne({ _id: previous._id, sending: { $ne: true }, updatedAt: previous.updatedAt },
            { $set: fields, ...(file ? { $unset: { telegramFile: 1 } } : {}) })
          if (!result.matchedCount) throw new WebError('Пак изменился. Открой его заново', 409)
          id = previous._id
        } else id = (await ContentPack.create(fields))._id
      } catch (error) {
        if (file && preview) await bucket.delete(preview)
        throw error
      }
      if (file && previous?.preview) await bucket.delete(previous.preview)
      return ok({ id: String(id), version: (await ContentPack.findById(id).lean())?.updatedAt })
    }
    const products = admin ? packProducts : await allowedProducts(uid)
    const filter = admin ? {} : { published: true, draft: { $ne: true }, product: { $in: products.map(p => p.id) } }
    const inbox = route.match(/^\/requests(?:\/([a-f0-9]{24}))?$/)
    if (inbox || (!route && request.method === 'GET')) {
      const groups = await libraryGroups()
      const topics = Object.fromEntries(products.map(p => {
        const choices = groups.find(g => g.product === p.id)?.topics.map(t => t.name) ?? []
        return [p.id, [...new Set([...choices, 'Шаблоны PSD'])]]
      }))
      if (inbox) return ok(await libraryRequests(request, admin, uid, topics, inbox[1]))
      const params = new URL(request.url!, 'http://localhost').searchParams
      const paged = !admin && params.has('page')
      const limit = 24
      const page = Number(params.get('page'))
      if (paged && (!Number.isSafeInteger(page) || page < 0 || page > 1000000))
        throw new WebError('Проверь номер страницы')
      const selected = params.get('product')
      const category = params.get('category')
      const saved = favorites.filter(id => /^[a-f0-9]{24}$/.test(id)).map(id => new mongoose.Types.ObjectId(id))
      const terms: PipelineStage[] = [{ $match: filter }]
      const popular = paged && params.get('sort') === 'popular'
      if (paged) {
        if (selected && selected !== 'all') terms.push({ $match: { product: selected } })
        if (category && category !== 'all') terms.push({ $match: { categories: category } })
        if (params.get('saved') === 'true') terms.push({ $match: { _id: { $in: saved } } })
        const query = params.get('q')?.trim().slice(0, 100)
        if (query) {
          const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i')
          terms.push({ $match: { $or: [
            { title: pattern }, { topic: pattern }, { categories: pattern }, { product: pattern },
            { product: { $in: products.filter(p => pattern.test(p.name)).map(p => p.id) } },
          ] } })
        }
      }
      if (popular) terms.push(
        { $set: { packId: { $toString: '$_id' } } },
        { $lookup: { from: UserModel.collection.name, localField: 'packId', foreignField: 'favoritePacks',
          pipeline: [{ $count: 'n' }], as: 'savedBy' } },
        { $set: { saves: { $ifNull: [{ $first: '$savedBy.n' }, 0] } } },
        { $sort: { saves: -1, createdAt: -1, _id: -1 } },
      )
      else terms.push({ $sort: { createdAt: -1, _id: -1 } })
      if (paged) terms.push({ $skip: page * limit }, { $limit: limit + 1 })
      const [rows, total, favoriteCount] = await Promise.all([
        ContentPack.aggregate<InstanceType<typeof ContentPack> & { saves?: number }>(terms),
        paged && !page ? ContentPack.countDocuments(filter) : undefined,
        paged && !page ? saved.length ? ContentPack.countDocuments({ ...filter, _id: { $in: saved } }) : 0 : undefined,
      ])
      const more = paged && rows.length > limit
      if (more) rows.pop()
      const counts = popular ? undefined : await saveCounts(rows.filter(p => !p.draft).map(p => String(p._id)))
      return ok({ total, favoriteCount, more, products, topics, groups: admin ? groups : undefined, categories: packCategories, packs: rows.map(pack => ({
        id: String(pack._id), title: pack.title || '', product: pack.product || '', mime: pack.mime || '',
        topic: pack.topic ?? (pack.categories.includes('Photoshop') ? 'Шаблоны PSD' : 'Футажи'),
        draft: !!pack.draft, mediaKey: String(pack.preview ?? (pack.telegramRevision || 0)),
        categories: pack.categories.filter(c => packCategories.includes(c)), links: pack.links, published: pack.published,
        saves: pack.saves ?? counts?.get(String(pack._id)) ?? 0, favorite: favorites.includes(String(pack._id)), telegram: !!pack.telegramKey && !pack.manual, version: pack.updatedAt,
      })) })
    }
    const match = route.match(/^\/([a-f0-9]{24})\/(preview|favorite|publish)$/)
    if (!match) throw new WebError('Не найдено', 404)
    const [, id, action] = match
    const pack = await ContentPack.findOne({ ...filter, _id: id }).lean()
    if (!pack || (pack.draft && action !== 'preview')) throw new WebError('Пак недоступен', 404)
    if (action === 'preview' && request.method === 'GET') {
      if (pack.telegramFile) return await streamFile(telegram, pack.telegramFile, response)
      if (!pack.preview || !pack.mime) throw new WebError('Нет превью', 404)
      response.writeHead(200, { 'content-type': pack.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
      await pipeline(storage().openDownloadStream(pack.preview), response).catch(() => response.destroy())
      return
    }
    if (!post || action !== (admin ? 'publish' : 'favorite')) throw new WebError('Не найдено', 404)
    const value = (await readJson(request))?.value
    if (typeof value !== 'boolean') throw new WebError('Проверь данные')
    if (admin) await ContentPack.updateOne({ _id: id }, { $set: { published: value } })
    else {
      await UserModel.updateOne({ telegramId: uid }, value ? { $addToSet: { favoritePacks: id } } : { $pull: { favoritePacks: id } })
      return ok({ ok: true, saves: await UserModel.countDocuments({ favoritePacks: id }) })
    }
    return ok({ ok: true })
  }
}
