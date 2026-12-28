import { completeRequests } from '../services/requestQueue.js'
import { libraryGroups } from './libraryGroups.js'
import type { Message } from 'grammy/types'
import { getCartableProducts } from '../config/products.js'
import { ContentPack } from '../models/ContentPack.js'

export const packCategories = ['Motion Backgrounds', 'Motion Titles', 'Still Backgrounds', 'Still Titles',
  'Pro Layers', 'Pro Titles', 'Slide Templates', 'Loops', 'Countdown', 'Countdown Timers',
  'Stock Video', 'Stock Photo', 'Banner', 'Photoshop', 'After Effects', 'Premiere Pro', 'Pro Theme', 'Pro Bundle']
export const packProducts = getCartableProducts().map(({ id, name }) => ({ id, name }))

export function safeLink(value: unknown) {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password
  } catch { return false }
}

export function parsePack(message: Message, topicName = '') {
  const caption = message.caption || ''
  const lines = caption.split(/\r?\n/).map(line => line.trim()).filter(Boolean)
  const title = lines.shift()?.replace(/^[«“"]|[»”"]$/g, '').trim()
  const categories = packCategories.filter(name => lines.some(line => line.toLowerCase() === name.toLowerCase()))
  if (!categories.includes('Photoshop') && (/psd|photoshop/i.test(topicName) ||
    lines.some(line => /^(?:шаблоны?\s+)?psd$/i.test(line)))) categories.push('Photoshop')
  const links: { label: string; url: string }[] = []
  function add(label: string, url: string) {
    if (safeLink(url) && label.trim() && !links.some(link => link.url === url))
      links.push({ label: label.trim().slice(0, 60), url })
  }
  for (const entity of message.caption_entities ?? []) {
    const text = caption.slice(entity.offset, entity.offset + entity.length)
    if (entity.type === 'text_link') add(text, entity.url)
    if (entity.type === 'url') {
      const prefix = caption.slice(0, entity.offset).split(/[\n|]/).pop()?.trim().replace(/:$/, '')
      add(prefix || 'Ссылка', text)
    }
  }
  for (const button of message.reply_markup?.inline_keyboard.flat() ?? [])
    if ('url' in button) add(button.text, button.url)
  const video = message.animation ?? message.video
  const file = video ?? message.sticker ?? message.photo?.at(-1) ?? message.document
  const mime = video ? video.mime_type || 'video/mp4' : message.sticker ? (message.sticker.is_video ? 'video/webm' : message.sticker.is_animated ? undefined : 'image/webp') : message.photo ? 'image/jpeg' : message.document?.mime_type
  if (!title || title.length > 100 || !categories.length || !file || !mime ||
    !['image/gif', 'image/jpeg', 'image/png', 'image/webp', 'video/webm', 'video/mp4'].includes(mime) || !links.length) return
  return { title, categories, links, telegramFile: file.file_id, mime }
}

// No replies in content groups. Only the configured publishing bot may write to the library.
export function isLibrarySender(message: Message) {
  if (!message.from?.is_bot || message.chat.type === 'private') return false
  const sender = process.env.LIBRARY_BOT_ID
  return sender ? message.from.id === Number(sender) :
    !!process.env.LIBRARY_BOT_USERNAME && message.from.username?.toLowerCase() === process.env.LIBRARY_BOT_USERNAME.replace(/^@/, '').toLowerCase()
}

export async function syncPack(message: Message, updateId: number, api?: import('grammy').Api) {
  if (!isLibrarySender(message)) return
  const sources = (await libraryGroups()).filter(group => group.chat === String(message.chat.id))
  if (sources.length !== 1) return
  const source = sources[0]
  const thread = message.message_thread_id
  const configured = source.topics.find(t => t.thread && Number(t.thread) === thread)?.name
  const data = parsePack(message, configured)
  const telegramKey = message.chat.id + ':' + message.message_id
  const telegramRevision = message.edit_date ?? message.date
  const filter = { telegramKey, manual: { $ne: true }, $or: [{ telegramRevision: { $lt: telegramRevision } },
    { telegramRevision, telegramUpdate: { $lt: updateId } }] }
  if (!data) {
    if (message.edit_date) await ContentPack.updateOne(filter, { $set: { published: false, telegramRevision, telegramUpdate: updateId } })
    return
  }
  const topic = configured
    ?? (data.categories.includes('Photoshop') ? 'Шаблоны PSD' : 'Футажи')
  const fields = { ...data, topic, thread, product: source.product, telegramRevision, telegramUpdate: updateId }
  // An edit must never reactivate a pack hidden by a moderator.
  try {
    await ContentPack.updateOne(filter, { $set: fields, $setOnInsert: { published: true } }, { upsert: true })
  } catch (error) {
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 11000)) throw error
    await ContentPack.updateOne(filter, { $set: fields })
  }
  const published = await ContentPack.exists({ telegramKey, telegramUpdate: updateId, published: true, draft: { $ne: true } })
  if (published) await completeRequests(String(published._id), data.title, fields, api)
}
