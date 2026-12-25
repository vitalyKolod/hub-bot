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
