import test from 'node:test'
import assert from 'node:assert/strict'
import type { Message } from 'grammy/types'
import { isLibrarySender, parsePack, safeLink } from '../src/services/contentLibrary.service.js'

const caption = '🌊 Resonance Pack\nMotion Backgrounds\nStill Titles\nИсточник | Скачать'
const post = {
  from: { id: 33, is_bot: true, username: 'Publisher_bot' },
  chat: { type: 'supergroup', id: -321 },
  caption, caption_entities: [{ type: 'text_link', offset: caption.indexOf('Источник'), length: 8, url: 'https://example.org' }],
  reply_markup: { inline_keyboard: [[{ text: 'Скачать', url: 'https://example.org/file' }]] },
  photo: [{ file_id: 'small' }, { file_id: 'large' }],
} as unknown as Message

test('imports Telegram caption entities, buttons and largest photo', () => {
  assert.deepEqual(parsePack(post), {
    title: '🌊 Resonance Pack', categories: ['Motion Backgrounds', 'Still Titles'],
    links: [{ label: 'Источник', url: 'https://example.org' }, { label: 'Скачать', url: 'https://example.org/file' }],
    telegramFile: 'large', mime: 'image/jpeg',
  })
})
test('skips unrelated captions, missing previews and unsafe links', () => {
  assert.equal(parsePack({ ...post, caption: 'Hello' }), undefined)
  assert.equal(parsePack({ ...post, photo: undefined }), undefined)
  for (const url of ['javascript:void(0)', 'https://a:b@example.org', 'http://example.org']) assert.equal(safeLink(url), false)
})
test('only the configured sender can sync, numeric ID takes priority', t => {
  const saved = process.env
  t.after(() => { process.env = saved })
  process.env = { ...saved, LIBRARY_BOT_USERNAME: '@publisher_bot', LIBRARY_BOT_ID: '' }
  assert.ok(isLibrarySender(post))
  process.env.LIBRARY_BOT_ID = '123'
  assert.equal(isLibrarySender(post), false)
  process.env.LIBRARY_BOT_ID = '33'
  assert.ok(isLibrarySender(post))
})

test('PSD posts can be identified by caption or configured forum thread', () => {
  const psd = { ...post, caption: 'Sunday\nШаблоны PSD', caption_entities: [] }
  assert.deepEqual(parsePack(psd)?.categories, ['Photoshop'])
  assert.deepEqual(parsePack({ ...psd, caption: 'Sunday' }, 'Шаблоны PSD')?.categories, ['Photoshop'])
})

test('library requests normalize batches, reject malformed links and enforce limits', async () => {
  const { requestLinks } = await import('../src/api/libraryRequests.js')
  assert.deepEqual(requestLinks(['https://EXAMPLE.org', 'https://example.org/', 'https://example.org/a']), ['https://example.org/', 'https://example.org/a'])
  for (const bad of [[], ['javascript:foo'], ['https://a:b@example.org'], ['https://example.org/b a'], Array(51).fill('https://example.org')])
    assert.throws(() => requestLinks(bad))
})

test('imports the catalog categories in order and keeps both countdown labels distinct', () => {
  const names = ['Motion Backgrounds', 'Motion Titles', 'Still Backgrounds', 'Still Titles',
    'Pro Layers', 'Pro Titles', 'Slide Templates', 'Loops', 'Countdown', 'Countdown Timers',
    'Stock Video', 'Stock Photo', 'Banner', 'Photoshop', 'After Effects', 'Premiere Pro', 'Pro Theme', 'Pro Bundle']
  assert.deepEqual(parsePack({ ...post, caption: ['Pack', ...names, 'Social Media', 'Elements'].join('\n'),
    caption_entities: [] })?.categories, names)
})

test('download requests resolve a service without requiring the subscription picker', async () => {
  const { requestProduct } = await import('../src/api/libraryRequests.js')
  const topics = { cmg: ['Футажи'], storyloops: ['Футажи'] }
  const resolve = (url: string) => requestProduct([url], topics, 'Футажи')
  assert.equal(resolve('https://www.storyloop.com/a'), 'storyloops')
  assert.equal(resolve('https://storyloop.com.example.org/a'), 'unassigned')
  assert.equal(requestProduct(['https://example.org/a'], { cmg: ['Футажи'] }, 'Футажи'), 'cmg')
  assert.throws(() => resolve('https://procontent.com/a'), /подписки/)
  assert.throws(() => requestProduct(['https://example.org'], {}, 'Футажи'), /подписка/)
})

test('paste separates URLs, preserves query strings and reports invalid entries', async () => {
  const { parseRequestLinks } = await import('../web/lib/request-links.js')
  const parsed = parseRequestLinks('https://EXAMPLE.org/a,https://example.org/b?x=1&y=2; https://example.org/a/\nhttps://example.org/a?utm_medium=chat')
  assert.deepEqual(parsed, { links: ['https://example.org/a', 'https://example.org/b?x=1&y=2'], repeats: true, invalid: 0 })
  assert.equal(parseRequestLinks('https://example.org/ javascript:bad').invalid, 2)
})

test('additional requests keep the existing pack and recover missing links after publication', async t => {
  const { Readable } = await import('node:stream')
  const { libraryRequests } = await import('../src/api/libraryRequests.js')
  const { LibraryRequest } = await import('../src/models/LibraryRequest.js')
  const { ContentPack } = await import('../src/models/ContentPack.js')
  const url = 'https://procontent.renewedvision.com/assets/1'
  const topics = { procontent: ['Футажи'] }
  const pack = { _id: 'published', product: 'procontent', published: true, links: [
    { label: 'Источник', url: url + '/' }, { label: 'H.265 · FullHD', url: 'https://example.org/download' },
  ] }
  const rows: any[] = []
  const query = (items: any[]) => ({ select() { return this }, sort() { return this }, lean: async () => items })
  t.mock.method(ContentPack, 'find', () => query([pack]))
  t.mock.method(LibraryRequest, 'find', () => query(rows))
  t.mock.method(LibraryRequest, 'insertMany', (items: any[]) => { rows.push(...items); return items })
  const send = (values: string[]) => {
    const body = { topic: '', links: [url], note: '', formats: { procontent: values } }
    const request = Object.assign(Readable.from([JSON.stringify(body)]), { method: 'POST' })
    return libraryRequests(request as any, false, 1, topics) as Promise<any>
  }
  assert.equal((await send([])).available, 1)
  assert.equal((await send(['H.265 · FullHD'])).available, 1)
  await assert.rejects(send(['ProRes']), /формат/)
  assert.equal((await send(['H.265 · FullHD', 'H.265 · 4K'])).created, 1)
  assert.deepEqual(rows[0].formats, ['H.265 · 4K'])
  assert.equal(rows[0].product, 'procontent')
  assert.equal(rows[0].packId, 'published')
  assert.equal((await send(['H.265 · 4K'])).pending, 1)
  delete rows[0].packId
  rows[0].status = 'done'
  const result = await libraryRequests({ method: 'GET' } as any, false, 1, {}) as any[]
  assert.equal(result[0].packId, 'published')
})

test('quality decisions resolve each participant independently and preserve unknown legacy formats', async () => {
  const { allowedFormats, packAvailability, requestedOnly, resolution } = await import('../web/lib/request-formats.js')
  assert.deepEqual(allowedFormats(''), ['FullHD', '4K', 'ProRes'])
  const legacy = packAvailability({ product: 'storyloops', links: [{ label: 'Скачать' }] })
  assert.deepEqual(legacy.formats, [])
  assert.equal(resolution(['4K'], legacy), 'working')
  const pack = { formats: ['FullHD'], unavailable: ['ProRes'] }
  assert.deepEqual(requestedOnly(['FullHD','4K','ProRes'], pack), ['4K'])
  assert.equal(resolution(['FullHD'], pack), 'done')
  assert.equal(resolution(['FullHD','4K'], pack), 'working')
  assert.equal(resolution(['ProRes'], pack), 'declined')
  assert.equal(resolution(['FullHD','ProRes'], pack), 'done')
})
