import test from 'node:test'
import assert from 'node:assert/strict'
import { buffer } from 'node:stream/consumers'
import { uploadPreview, readPreview, discardPreview } from '../src/api/diskPreviews.js'

test('new cover uses HUBCommunityRU / 00_Превью and never sends OAuth to signed file URLs', async t => {
  const token = process.env.HUB_PREVIEW_FOLDER_TOKEN
  t.after(() => {
    if (token === undefined) delete process.env.HUB_PREVIEW_FOLDER_TOKEN
    else process.env.HUB_PREVIEW_FOLDER_TOKEN = token
  })
  const bytes = Buffer.from('GIF89a')
  let path = ''
  let removed = false
  let denied = false
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init: RequestInit) => {
    const url = new URL(input)
    const authorization = new Headers(init.headers).get('authorization')
    if (url.hostname === 'cloud-api.yandex.net') {
      assert.equal(authorization, 'OAuth test')
      if (denied) return new Response(null, { status: 403 })
      const key = url.searchParams.get('path')!
      assert.match(key, /^disk:\/Все файлы \(HUBCommunityRU\)\/00_Превью\/[a-f0-9-]+\.gif$/)
      if (!path) path = key
      assert.equal(key, path)
      if (init.method === 'DELETE') {
        removed = true
        return new Response(null, { status: 204 })
      }
      return Response.json({ href: 'https://storage.example/file' })
    }
    assert.equal(authorization, null)
    if (init.method === 'PUT') {
      assert.deepEqual(Buffer.from(init.body as Uint8Array), bytes)
      return new Response(null, { status: 201 })
    }
    return new Response(bytes)
  })
  delete process.env.HUB_PREVIEW_FOLDER_TOKEN
  await assert.rejects(uploadPreview(bytes, 'image/gif'), /Подключи/)
  process.env.HUB_PREVIEW_FOLDER_TOKEN = 'test'
  const key = await uploadPreview(bytes, 'image/gif')
  assert.deepEqual(await buffer(await readPreview(key)), bytes)
  await discardPreview(key)
  assert.equal(removed, true)
  denied = true
  await assert.rejects(readPreview(key), /Нет доступа/)
})

test('legacy previews remain in app:/ and folder traversal is rejected', async t => {
  const token = process.env.HUB_DISK_TOKEN
  t.after(() => {
    if (token === undefined) delete process.env.HUB_DISK_TOKEN
    else process.env.HUB_DISK_TOKEN = token
  })
  process.env.HUB_DISK_TOKEN = 'legacy'
  const name = '00000000-0000-4000-8000-000000000000.mp4'
  const urls: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: URL) => {
    urls.push(input.searchParams.get('path')!)
    return new Response(null, { status: 404 })
  })
  await assert.rejects(readPreview(name))
  await assert.rejects(readPreview('hub/../' + name))
  assert.deepEqual(urls, ['app:/' + name])
})

test('reading a preview retries a transient Disk failure once', async t => {
  const token = process.env.HUB_PREVIEW_FOLDER_TOKEN
  t.after(() => {
    if (token === undefined) delete process.env.HUB_PREVIEW_FOLDER_TOKEN
    else process.env.HUB_PREVIEW_FOLDER_TOKEN = token
  })
  process.env.HUB_PREVIEW_FOLDER_TOKEN = 'test'
  const replies = [new Response(null, {status: 503}), Response.json({href:'https://storage.example/file'}), new Response('preview')]
  t.mock.method(globalThis, 'fetch', async () => replies.shift())
  const stream = await readPreview('hub/00000000-0000-4000-8000-000000000000.mp4')
  assert.equal((await buffer(stream)).toString(), 'preview')
  assert.equal(replies.length, 0)
})

test('temporary upload URL error retries without sending the cover twice', async t => {
  const token = process.env.HUB_PREVIEW_FOLDER_TOKEN
  t.after(() => {
    if (token === undefined) delete process.env.HUB_PREVIEW_FOLDER_TOKEN
    else process.env.HUB_PREVIEW_FOLDER_TOKEN = token
  })
  process.env.HUB_PREVIEW_FOLDER_TOKEN = 'test'
  const methods: string[] = []
  t.mock.method(globalThis, 'fetch', async (_: URL, init: RequestInit) => {
    methods.push(init.method!)
    if (methods.length === 1) return new Response(null, {status: 503})
    if (init.method === 'GET') return Response.json({href:'https://storage.example/file'})
    return new Response(null, {status: 201})
  })
  await uploadPreview(Buffer.from('GIF89a'), 'image/gif')
  assert.deepEqual(methods, ['GET','GET','PUT'])
})

test('persistent covers survive remote outages and use backup on local miss', async t => {
  const { mkdtemp, rm, readFile } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const root = await mkdtemp(join(tmpdir(), 'hub-preview-'))
  const old = { ...process.env }
  t.after(async () => {
    for (const k of ['HUB_PREVIEW_DIR', 'HUB_PREVIEW_FOLDER_TOKEN']) {
      if (old[k] === undefined) delete process.env[k]
      else process.env[k] = old[k]
    }
    await rm(root, { recursive: true, force: true })
  })
  process.env.HUB_PREVIEW_DIR = root
  process.env.HUB_PREVIEW_FOLDER_TOKEN = 'test'
  const bytes = Buffer.from('GIF89a')
  let calls = 0
  let offline = true
  t.mock.method(globalThis, 'fetch', async (input: string | URL, init: RequestInit) => {
    calls++
    if (offline) return new Response(null, { status: 503 })
    if (init.method === 'DELETE') return new Response(null, { status: 204 })
    if (init.method === 'PUT') return new Response(null, { status: 201 })
    if (new URL(input).hostname === 'cloud-api.yandex.net') return Response.json({ href: 'https://storage.example/file' })
    return new Response(bytes)
  })
  const key = await uploadPreview(bytes, 'image/gif')
  assert.deepEqual(await readFile(join(root, key)), bytes)
  calls = 0
  assert.deepEqual(await buffer(await readPreview(key)), bytes)
  await assert.rejects(readPreview('hub/../' + key))
  assert.equal(calls, 0)
  offline = false
  const another = await uploadPreview(bytes, 'image/gif')
  assert.equal(calls, 2)
  await discardPreview(another)
  await assert.rejects(readFile(join(root, another)), { code: 'ENOENT' })
  await rm(join(root, key))
  assert.deepEqual(await buffer(await readPreview(key)), bytes)
})
