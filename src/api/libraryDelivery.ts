import { completeRequests } from '../services/requestQueue.js'
import { InputFile, type Api } from 'grammy'
import type { MessageEntity } from 'grammy/types'
import mongoose from 'mongoose'
import { ContentPack } from '../models/ContentPack.js'
import { libraryGroups } from '../services/libraryGroups.js'
import { safeLink } from '../services/contentLibrary.service.js'
import { readPreview } from './diskPreviews.js'
import { WebError } from './client.js'

export async function deliverPack(api: Api, id: string, version: string) {
  const pack = await ContentPack.findOne({ _id: id, draft: true }).lean()
  if (!pack || pack.updatedAt.toISOString() !== version) throw new WebError('Черновик изменился. Обнови страницу', 409)
  const group = (await libraryGroups()).find(g => g.product === pack.product)
  const thread = group?.topics.find(t => t.name === pack.topic)?.thread
  if (!group?.chat || !thread) throw new WebError('Укажи ID группы и темы в настройках')
  if ((!pack.preview && !pack.diskPreview) || !pack.title || !pack.mime || !pack.categories.length || !pack.links.length ||
    !pack.links.every(l => l.label && safeLink(l.url))) throw new WebError('Заполни черновик перед отправкой')
  let caption = [pack.title, '', ...pack.categories, '', ''].join('\n')
  const entities: MessageEntity[] = [{ type: 'blockquote', offset: 0, length: pack.title.length }]
  for (const [i, link] of pack.links.entries()) {
    if (i) caption += ' | '
    entities.push({ type: 'text_link', offset: caption.length, length: link.label!.length, url: link.url! })
    caption += link.label
  }
  const opts = { message_thread_id: Number(thread), caption, caption_entities: entities }
  const chat = Number(group.chat)
  const lock = await ContentPack.updateOne({ _id: id, draft: true, sending: { $ne: true }, updatedAt: pack.updatedAt },
    { $set: { sending: true } })
  if (!lock.matchedCount) throw new WebError('Черновик уже отправляется', 409)
  let message
  try {
    const source = pack.diskPreview ? await readPreview(pack.diskPreview)
      : new mongoose.mongo.GridFSBucket(mongoose.connection.db!, { bucketName: 'packPreviews' }).openDownloadStream(pack.preview!)
    const media = new InputFile(source, 'cover.' + pack.mime.split('/')[1])
    message = pack.mime === 'video/mp4' ? await api.sendVideo(chat, media, opts)
      : pack.mime === 'image/gif' ? await api.sendAnimation(chat, media, opts)
      : ['image/jpeg', 'image/png'].includes(pack.mime) ? await api.sendPhoto(chat, media, opts)
      : await api.sendDocument(chat, media, { ...opts, disable_content_type_detection: true })
  } catch {
    await ContentPack.updateOne({ _id: id }, { $set: { sending: false } })
    throw new WebError('Не удалось подтвердить отправку. Проверь тему в Telegram перед повтором', 502)
  }
  await ContentPack.updateOne({ _id: id }, { $set: { draft: false, published: true, sending: false,
    telegramKey: chat + ':' + message.message_id, thread: Number(thread) } })
  await completeRequests(id, pack.title, pack.links)
}
