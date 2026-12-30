import { libraryThemes, mergeThemes, validTheme } from '../../web/lib/library-themes.js'
import { allowedFormats, packAvailability, qualityLabel } from '../../web/lib/request-formats.js'
import { TeamModel } from '../models/Team.js'
import { completeRequests } from '../services/requestQueue.js'
import { packPoster, removePoster } from './packPoster.js'
import { compactCover } from './compactCover.js'
import { previewIntros } from './previewIntro.js'
import { previewFiles } from './previewFiles.js'
import { packPreviewCache } from './packPreviewCache.js'
import { packStaging } from './packStaging.js'
import { packSaves } from './packSaves.js'
import { buffer } from 'node:stream/consumers'
import { uploadPreview, discardPreview } from './diskPreviews.js'
import { packMatches, publicationKeys } from './packMatches.js'
import { libraryRequests, requestDomains, requestLinks } from './libraryRequests.js'
import { deliverPack } from './libraryDelivery.js'
import { libraryGroups, saveGroups, libraryVisible, setLibraryVisible } from '../services/libraryGroups.js'
import mongoose, { type PipelineStage } from 'mongoose'
import { pipeline } from 'node:stream/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Api } from 'grammy'
import { ContentPack } from '../models/ContentPack.js'
import { UserModel } from '../models/User.js'
import { getTeamById } from '../services/team.service.js'
import { packCategories, packProducts, safeLink } from '../services/contentLibrary.service.js'
import { isTeamMember } from './auth/teamAccess.js'
import { WebError } from './client.js'
import { readJson, sendJson } from './http.js'
import { chunkUploads } from './supportUploads.js'
import { streamFile } from './workflows.js'

export function packPatterns(query: string) {
  const words = query.match(/[\p{L}\p{N}]+/gu)
  const terms = /[.:/]/.test(query) && !/\s/.test(query) || !words ? [query] : [...new Set(words)].slice(0, 16)
  return terms.map(term => new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[ёе]/gi, '[её]'), 'i'))
}

// Older packs may only carry format names in link labels. An explicit empty formats array wins.
export function qualityMatch(quality: string) {
  const variants = packProducts.flatMap(({ id }) => {
    const formats = allowedFormats(id).filter(format => qualityLabel(format) === quality)
    if (!formats.length) return []
    const labels = formats.map(format => new RegExp('^\\s*' + format.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$', 'i'))
    return [{ product: id, $or: [{ formats: { $in: formats } }, { formats: null, 'links.label': { $in: labels } }] }]
  })
  if (!variants.length) throw new WebError('Проверь качество')
  return { $or: variants }
}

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

async function libraryTeam(uid: number, id: string | null) {
  if (!id || !/^[a-f0-9]{24}$/i.test(id)) return null
  const team = await getTeamById(id)
  return team && (team.ownerId === uid || isTeamMember(team, uid)) ? team : null
}

function allowedProducts(team: Awaited<ReturnType<typeof libraryTeam>>) {
  if (!team) return []
  const now = Date.now()
  return packProducts.filter(({ id }) => {
    const sub = team.subscriptions.get(id)
    return sub?.status === 'active' && sub.expiresAt && sub.expiresAt.getTime() > now
  })
}

async function saveCounts(ids: string[]) {
  if (!ids.length) return new Map<string, number>()
  const pipeline: PipelineStage[] = [
    { $match: { favoritePacks: { $in: ids } } },
    { $project: { packs: { $setIntersection: ['$favoritePacks', ids] } } },
    { $unwind: '$packs' },
    { $group: { _id: '$packs', total: { $sum: 1 } } },
  ]
  const counts = new Map<string, number>()
  const groups = await Promise.all([TeamModel.aggregate(pipeline), UserModel.aggregate(pipeline)])
  for (const row of groups.flat()) counts.set(row._id, (counts.get(row._id) ?? 0) + row.total)
  return counts
}

export function libraryRoutes(telegram: Api) {
  const saves = packSaves()
  const files = previewFiles()
  const intros = previewIntros(files)
  const previews = packPreviewCache(undefined, undefined, files)
  async function storeCover(original: Buffer, mime: string) {
    const bytes = await compactCover(original, mime)
    const key = await uploadPreview(bytes, mime)
    previews.remember(key, bytes)
    void intros.get(key, mime, () => previews.bytes(key)).catch(() => {})
    await packPoster(key, async () => bytes).catch(() => console.warn('Не удалось создать кадр обложки'))
    return key
  }
  async function discardCover(key: string) {
    await Promise.all([files.remove(key), intros.remove(key), discardPreview(key), removePoster(key).catch(() => console.warn('Не удалось удалить кадр'))])
  }
  const staged = packStaging(storeCover, discardCover)
  const uploads = chunkUploads(50 * 1024 * 1024, 3)
  return async (request: IncomingMessage, response: ServerResponse, path: string, uid: number, favorites: string[] = [], recentPacks: string[] = []) => {
    const admin = path.startsWith('/api/admin/')
    const route = path.slice(admin ? '/api/admin/library'.length : '/api/library'.length)
    const post = request.method === 'POST'
    const ok = (data: unknown) => sendJson(response, 200, { data })
    if (admin && post && route === '/visibility') {
      const enabled = (await readJson(request))?.enabled
      if (typeof enabled !== 'boolean') throw new WebError('Выбери режим доступа')
      await setLibraryVisible(enabled)
      return ok({ enabled })
    }
    if (!admin && !await libraryVisible()) {
      if (!route && request.method === 'GET') return ok({ hidden: true, packs: [] })
      throw new WebError('Библиотека пока закрыта', 403)
    }
    if (post && route === '/matches') {
      const body = await readJson(request, 128 * 1024)
      const title = admin && typeof body?.title === 'string' ? body.title.trim().slice(0, 100) : ''
      const exclude = admin && typeof body?.exclude === 'string' && /^[a-f0-9]{24}$/.test(body.exclude) ? body.exclude : undefined
      const urls = admin && Array.isArray(body?.links) && !body.links.length ? [] : requestLinks(body?.links)
      return ok(await packMatches(urls, admin, title, exclude))
    }
    const check = route.match(/^\/saves\/([a-f0-9-]{36})$/)
    if (admin && check && request.method === 'GET') return ok(saves.status(uid, check[1]))
    const cover = route.match(/^\/uploads\/([a-f0-9-]{36})\/(prepare|cancel)$/)
    if (admin && cover && post) {
      const id = cover[1]
      if (cover[2] === 'cancel') staged.cancel(uid, id)
      else {
        const { size } = await readJson(request) ?? {}
        const bytes = uploads.take(uid, { upload: id, size, name: 'cover' })
        staged.start(uid, id, bytes, detect(bytes))
      }
      return ok({ ok: true })
    }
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
        if (previous.diskPreview) await discardCover(previous.diskPreview)
        return ok({ ok: true })
      }
      const { title, product, topic, categories, links, file } = body
      const webOnly = body.webOnly === true
      const draft = !webOnly && (!previous || !!previous.draft)
      const group = (await libraryGroups()).find(g => g.product === product)
      if (typeof title !== 'string' || title.length > 100 || typeof topic !== 'string' ||
          (!draft && (!title.trim() || !product)) || (product !== '' && !group) ||
          (topic && !group?.topics.some(t => t.name === topic))) throw new WebError('Проверь название, группу и тему')
      if (!Array.isArray(categories) || (!draft && !categories.length) || categories.length !== new Set(categories).size ||
          !categories.every(c => packCategories.includes(c))) throw new WebError('Проверь категории')
      if (body.themes !== undefined && (!Array.isArray(body.themes) || !body.themes.every(validTheme)))
        throw new WebError('Проверь тематики')
      const themes = body.themes === undefined ? previous?.themes :
        mergeThemes(body.themes, await ContentPack.distinct('themes'))
      if (body.themes && themes?.length !== body.themes.length) throw new WebError('Тематики не должны повторяться')
      if (!Array.isArray(links) || (!draft && !links.length) || links.length > 8 ||
          !links.every(l => typeof l?.label === 'string' && l.label.length <= 60 &&
            typeof l.url === 'string' && l.url.length <= 2048 && (draft || (l.label.trim() && safeLink(l.url)))) ||
          (!draft && new Set(links.map(l => l.url.trim())).size !== links.length))
        throw new WebError('Укажи подпись и полную HTTPS-ссылку')
      // Keep a hidden folder outside links so neither the indexed download route nor Telegram can serve it.
      const hiddenDownloadUrl = body.hiddenDownloadUrl === undefined
        ? previous?.hiddenDownloadUrl ?? '' : body.hiddenDownloadUrl
      if (typeof hiddenDownloadUrl !== 'string' || (hiddenDownloadUrl && (
        hiddenDownloadUrl.length > 2048 || !safeLink(hiddenDownloadUrl) || links.some(l => /^(скачать|download)$/i.test(l.label.trim())) ||
        !links.some(l => l.label.trim() && !/^(источник|source)$/i.test(l.label.trim()) && safeLink(l.url))
      ))) throw new WebError('Для скрытия «Скачать» добавь другую ссылку на файл')
      const allowed = allowedFormats(product)
      const formats = body.formats ?? (previous ? packAvailability(previous).formats : [])
      const unavailable = body.unavailable ?? previous?.unavailable ?? []
      if (![formats, unavailable].every(values => Array.isArray(values) && values.every(v => allowed.includes(v))) ||
          new Set([...formats, ...unavailable]).size !== formats.length + unavailable.length)
        throw new WebError('Проверь форматы подписки')
      if (!draft && formats.length && !links.some((l: {label:string}) => !/^(источник|source)$/i.test(l.label.trim())))
        throw new WebError('Добавь ссылку для скачивания')
      const save = async () => {
        const keys = draft ? [] : await publicationKeys(title.trim(), links, previous?._id.toString())
        let mime = previous?.mime ?? ''
        let preview = previous?.preview
        let diskPreview = previous?.diskPreview
        const prepared = file?.prepared === true ? await staged.claim(uid, file.upload) : undefined
        if (prepared) {
          mime = prepared.mime
          diskPreview = prepared.diskPreview
          preview = undefined
        }
        let bytes = file && !prepared ? uploads.take(uid, file) : undefined
        if (bytes) mime = detect(bytes)
        if (!draft && !mime) throw new WebError('Добавь обложку')
        // A buffered draft already has a GridFS cover. Move it only on web publication.
        if (webOnly && !bytes && !diskPreview && preview) bytes = await buffer(bucket.openDownloadStream(preview))
        if (bytes) {
          diskPreview = await storeCover(bytes, mime)
          preview = undefined
        }
        if (webOnly && !diskPreview) throw new WebError('Добавь обложку')
        const replaced = !!(bytes || prepared)
        const fields = { formats, unavailable, hiddenDownloadUrl: hiddenDownloadUrl.trim(), publicationKeys: keys, product, topic, title: title.trim(), categories, themes, mime, preview, diskPreview, draft, manual: true,
          published: !draft && (!previous || previous.draft || previous.published),
          links: links.map(({ label, url }: { label: string; url: string }) => ({ label: label.trim(), url: url.trim() })) }
        let id
        try {
          if (previous) {
            const result = await ContentPack.updateOne({ _id: previous._id, sending: { $ne: true }, updatedAt: previous.updatedAt },
              { $set: fields, ...(replaced ? { $unset: { telegramFile: 1, ...(diskPreview ? { preview: 1 } : {}) } } : {}) })
            if (!result.matchedCount) throw new WebError('Пак изменился. Открой его заново', 409)
            id = previous._id
          } else id = (await ContentPack.create(fields))._id
        } catch (error) {
          if (replaced && diskPreview) await discardCover(diskPreview)
          if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000)
            throw new WebError('Пак с таким названием или источником уже опубликован', 409)
          throw error
        }
        if (fields.published) await completeRequests(String(id), fields.title, fields, telegram)
        if (replaced && previous?.preview) await bucket.delete(previous.preview)
        if (replaced && previous?.diskPreview) void discardCover(previous.diskPreview)
        return { id: String(id), version: (await ContentPack.findById(id).lean())?.updatedAt }
      }
      if (typeof body.saveId === 'string' && /^[a-f0-9-]{36}$/.test(body.saveId))
        return ok(await saves.startFast(uid, body.saveId, save))
      return ok(await save())
    }
    const products = packProducts
    const filter = admin ? {} : { published: true, draft: { $ne: true }, product: { $in: products.map(p => p.id) } }
    const inbox = route.match(/^\/requests(?:\/([a-f0-9]{24}))?$/)
    if (inbox || (!route && request.method === 'GET')) {
      const params = new URL(request.url!, 'http://localhost').searchParams
      const teamId = admin ? '' : params.get('teamId') || ''
      const team = await libraryTeam(uid, teamId)
      if (inbox && teamId && !team) throw new WebError('Нет доступа к команде', 403)
      if (teamId) favorites = team?.favoritePacks ?? []
      if (inbox && request.method === 'GET') return ok(await libraryRequests(request, admin, uid, {}, inbox[1], teamId))
      const groups = await libraryGroups()
      const subscribed = admin || inbox ? products : allowedProducts(team)
      const topics = Object.fromEntries(products.map(p => {
        const choices = groups.find(g => g.product === p.id)?.topics.map(t => t.name) ?? []
        return [p.id, [...new Set([...(choices.length ? choices : ['Футажи']), 'Шаблоны PSD'])]]
      }))
      if (inbox) return ok(await libraryRequests(request, admin, uid, topics, inbox[1], teamId, telegram))
      const paged = !admin && params.has('page')
      const limit = 24
      const page = Number(params.get('page'))
      if (paged && (!Number.isSafeInteger(page) || page < 0 || page > 1000000))
        throw new WebError('Проверь номер страницы')
      const focus = !admin && params.get('pack')
      if (focus && !/^[a-f0-9]{24}$/.test(focus)) throw new WebError('Проверь ссылку на пак')
      const selected = params.get('product')
      const category = params.get('category')
      const saved = favorites.filter(id => /^[a-f0-9]{24}$/.test(id)).map(id => new mongoose.Types.ObjectId(id))
      const recent = paged && params.get('sort') === 'recent'
      const popular = paged && params.get('sort') === 'popular'
      const query = paged ? params.get('q')?.trim().slice(0, 2048) : ''
      const terms: PipelineStage[] = [{ $match: filter }]
      if (focus) terms.push({ $match: { _id: new mongoose.Types.ObjectId(focus) } })
      if (paged) {
        if (selected && selected !== 'all') terms.push({ $match: { product: selected } })
        if (category && category !== 'all') terms.push({ $match: { categories: category } })
        const quality = params.get('quality')
        if (quality && quality !== 'all') terms.push({ $match: qualityMatch(quality) })
        const theme = params.get('theme')
        if (theme && theme !== 'all') {
          if (!validTheme(theme)) throw new WebError('Проверь тематику')
          terms.push({ $match: { themes: theme } })
        }
        if (params.get('saved') === 'true') terms.push({ $match: { _id: { $in: saved } } })
      }
      if (recent) terms.push(
        { $match: { _id: { $in: recentPacks.map(id => new mongoose.Types.ObjectId(id)) } } },
        { $set: { viewOrder: { $indexOfArray: [recentPacks, { $toString: '$_id' }] } } },
        { $sort: { viewOrder: 1 } },
      )
      else if (!popular && !query) terms.push({ $sort: { createdAt: -1, _id: -1 } })
      if (paged && !popular && !query) terms.push({ $skip: page * limit }, { $limit: limit + 1 })
      // Restrict links before search so a query cannot match a private download URL.
      if (!admin) terms.push(
        { $set: { locked: { $not: [{ $in: ['$product', subscribed.map(p => p.id)] }] } } },
        // Legacy packs can store quality only in download labels. Keep labels private to the projection.
        { $set: { qualityLabels: '$links.label', links: { $cond: ['$locked', {
          $filter: { input: '$links', as: 'link', cond: {
            $regexMatch: { input: { $ifNull: ['$$link.label', ''] }, regex: /^(источник|source)$/i },
          } },
        }, '$links'] } } },
      )
      if (query) {
        for (const pattern of packPatterns(query)) {
          terms.push({ $match: { $or: [
            { title: pattern }, { 'links.url': pattern }, { topic: pattern }, { categories: pattern }, { product: pattern },
            { product: { $in: products.filter(p => pattern.test(p.name)).map(p => p.id) } },
          ] } })
        }
      }
      if (popular) terms.push(
        { $set: { packId: { $toString: '$_id' } } },
        { $lookup: { from: TeamModel.collection.name, localField: 'packId', foreignField: 'favoritePacks',
          pipeline: [{ $count: 'n' }], as: 'savedBy' } },
        { $lookup: { from: UserModel.collection.name, localField: 'packId', foreignField: 'favoritePacks',
          pipeline: [{ $count: 'n' }], as: 'personal' } },
        { $set: { saves: { $add: [{ $ifNull: [{ $first: '$savedBy.n' }, 0] }, { $ifNull: [{ $first: '$personal.n' }, 0] }] } } },
        { $sort: { saves: -1, createdAt: -1, _id: -1 } },
      )
      else if (query && !recent) terms.push({ $sort: { createdAt: -1, _id: -1 } })
      if (paged && (popular || query)) terms.push({ $skip: page * limit }, { $limit: limit + 1 })
      const [rows, total, favoriteCount, visible, customThemes] = await Promise.all([
        ContentPack.aggregate<InstanceType<typeof ContentPack> & { saves?: number; locked?: boolean; qualityLabels?: string[] }>(terms),
        paged && !page ? ContentPack.countDocuments(filter) : undefined,
        paged && !page ? saved.length ? ContentPack.countDocuments({ ...filter, _id: { $in: saved } }) : 0 : undefined,
        admin ? libraryVisible() : undefined,
        admin || !page ? ContentPack.distinct('themes', filter) : [],
      ])
      const more = paged && rows.length > limit
      if (more) rows.pop()
      const counts = popular ? undefined : await saveCounts(rows.filter(p => !p.draft).map(p => String(p._id)))
      const themes = mergeThemes([...libraryThemes, ...customThemes.sort((a,b) => a.localeCompare(b, 'ru'))])
      return ok({ visible, total, favoriteCount, more, products, themes, topics, requestDomains, groups: admin ? groups : undefined, categories: packCategories, packs: rows.map(pack => ({
        ...packAvailability({ ...pack, links: pack.qualityLabels?.map(label => ({ label })) ?? pack.links }), id: String(pack._id), title: pack.title || '', product: pack.product || '', mime: pack.mime || '',
        topic: pack.topic ?? (pack.categories.includes('Photoshop') ? 'Шаблоны PSD' : 'Футажи'),
        ...(admin && pack.hiddenDownloadUrl && { hiddenDownloadUrl: pack.hiddenDownloadUrl }),
        draft: !!pack.draft, poster: !!pack.diskPreview, mediaKey: String(pack.diskPreview ?? pack.preview ?? (pack.telegramRevision || 0)),
        themes: pack.themes ?? [], categories: pack.categories.filter(c => packCategories.includes(c)), links: admin ? pack.links : pack.links.map((link, index) =>
          /^(источник|source)$/i.test(link.label?.trim() ?? '') ? link : {
            label: link.label, url: `/api/library/${pack._id}/download?index=${index}&version=${pack.updatedAt.getTime()}&teamId=${teamId}`,
          }), locked: !!pack.locked, published: pack.published,
        saves: pack.saves ?? counts?.get(String(pack._id)) ?? 0, favorite: favorites.includes(String(pack._id)), telegram: !!pack.telegramKey && !pack.manual, version: pack.updatedAt,
      })) })
    }
    const match = route.match(/^\/([a-f0-9]{24})\/(preview|poster|intro|download|view|favorite|publish)$/)
    if (!match) throw new WebError('Не найдено', 404)
    const [, id, action] = match
    const pack = await ContentPack.findOne({ ...filter, _id: id }).lean()
    if (!pack || (pack.draft && !['preview', 'poster', 'intro'].includes(action))) throw new WebError('Пак недоступен', 404)
    if (!admin && action === 'download' && request.method === 'GET') {
      const params = new URL(request.url!, 'http://localhost').searchParams
      const index = params.get('index')
      const link = index && /^\d+$/.test(index) ? pack.links[Number(index)] : undefined
      if (!link || !safeLink(link.url) || params.get('version') !== String(pack.updatedAt.getTime()))
        throw new WebError('Пак изменился. Открой его заново', 409)
      if (!allowedProducts(await libraryTeam(uid, params.get('teamId'))).some(product => product.id === pack.product))
        throw new WebError('В выбранной команде нет действующей подписки на этот сервис', 403)
      return ok({ url: link.url })
    }
    if (!admin && post && action === 'view') {
      // Move the pack to the front atomically, including concurrent opens on other devices.
      await UserModel.updateOne({ telegramId: uid }, [
        { $set: { recentPacks: { $slice: [
          { $concatArrays: [[id], { $filter: {
            input: { $ifNull: ['$recentPacks', []] }, as: 'seen', cond: { $ne: ['$$seen', id] },
          } }] }, 24,
        ] } } },
      ], { updatePipeline: true })
      return ok({ ok: true })
    }
    if (action === 'intro' && request.method === 'GET') {
      const key = pack.diskPreview
      const clip = key && pack.mime ? await intros.get(key, pack.mime, () => previews.bytes(key)) : undefined
      response.writeHead(clip ? 200 : 204, {
        'content-type': 'video/mp4', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
      })
      response.end(clip)
      return
    }
    if (action === 'poster' && request.method === 'GET') {
      const key = pack.diskPreview
      if (!key) throw new WebError('Нет кадра', 404)
      const jpeg = await packPoster(key, () => previews.bytes(key))
      response.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
      response.end(jpeg)
      return
    }
    if (action === 'preview' && request.method === 'GET') {
      if (pack.telegramFile) return await streamFile(telegram, pack.telegramFile, response)
      if (!pack.mime) throw new WebError('Нет превью', 404)
      const part = new URL(request.url!, 'http://hub').searchParams.get('part')
      if (pack.diskPreview && part !== null) {
        if (!/^([0-9]|1[0-6])$/.test(part)) throw new WebError('Нет фрагмента', 416)
        const bytes = await previews.bytes(pack.diskPreview)
        const size = 3 * 1024 * 1024
        const start = Number(part) * size
        if (start >= bytes.length) throw new WebError('Нет фрагмента', 416)
        const end = Math.min(start + size, bytes.length)
        response.writeHead(200, {
          'content-type': pack.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff',
          'x-hub-more': end < bytes.length ? '1' : '0',
        })
        response.end(bytes.subarray(start, end))
        return
      }
      const media = pack.diskPreview ? await previews.read(pack.diskPreview)
        : pack.preview ? storage().openDownloadStream(pack.preview) : null
      if (!media) throw new WebError('Нет превью', 404)
      response.writeHead(200, { 'content-type': pack.mime, 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
      await pipeline(media, response).catch(() => response.destroy())
      return
    }
    if (!post || action !== (admin ? 'publish' : 'favorite')) throw new WebError('Не найдено', 404)
    const value = (await readJson(request))?.value
    if (typeof value !== 'boolean') throw new WebError('Проверь данные')
    if (admin) {
      const keys = value && !pack.draft ? await publicationKeys(pack.title || '', pack.links, id) : []
      const current = await ContentPack.findOneAndUpdate({ _id: id, updatedAt: pack.updatedAt },
        { $set: { published: value, publicationKeys: keys } }, { new: true }).lean()
      if (!current) throw new WebError('Пак изменился. Обнови страницу', 409)
      if (value && current && !current.draft) await completeRequests(id, current.title || '', current, telegram)
    } else {
      const teamId = new URL(request.url!, 'http://localhost').searchParams.get('teamId')
      const change = value ? { $addToSet: { favoritePacks: id } } : { $pull: { favoritePacks: id } }
      if (teamId) {
        if (!await libraryTeam(uid, teamId)) throw new WebError('Нет доступа к команде', 403)
        const result = await TeamModel.updateOne({ _id: teamId, $or: [{ ownerId: uid },
          { members: { $elemMatch: { telegramId: uid, status: { $in: ['active', null] } } } }] }, change)
        if (!result.matchedCount) throw new WebError('Нет доступа к команде', 403)
      } else await UserModel.updateOne({ telegramId: uid }, change)
      return ok({ ok: true, saves: (await saveCounts([id])).get(id) ?? 0 })
    }
    return ok({ ok: true })
  }
}
