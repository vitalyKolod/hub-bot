import test from 'node:test'
import assert from 'node:assert/strict'
import { Readable } from 'node:stream'
import { buffer } from 'node:stream/consumers'
import { packPreviewCache } from '../src/api/packPreviewCache.js'

test('reuse a complete preview, evict at the byte limit, skip oversized files', async () => {
  const reads: string[] = []
  const cache = packPreviewCache(async key => {
    reads.push(key)
    return Readable.from([Buffer.from(key)])
  }, 4)
  cache.remember('abc', Buffer.from('abc'))
  for (const key of ['abc','de','de','abc','12345','12345'])
    assert.equal((await buffer(await cache.read(key))).toString(), key)
  assert.deepEqual(reads, ['de','abc','12345','12345'])
})

test('simultaneous cards share one Disk transfer and failure allows retry', async () => {
  let calls = 0
  const cache = packPreviewCache(async () => {
    if (++calls === 1) throw new Error('offline')
    return Readable.from([Buffer.from('video')])
  })
  await assert.rejects(cache.read('a'), /offline/)
  const results = await Promise.all(['a','a','a'].map(async key => (await buffer(await cache.read(key))).toString()))
  assert.deepEqual(results, ['video','video','video'])
  assert.equal(calls, 2)
})

test('an abandoned first response never blocks another viewer', {timeout: 1000}, async () => {
  let loads = 0
  const cache = packPreviewCache(async () => {
    loads++
    return Readable.from([Buffer.from('cover')])
  })
  const unused = await cache.read('first')
  assert.equal((await buffer(await cache.read('first'))).toString(), 'cover')
  unused.destroy()
  assert.equal(loads, 1)
})

test('covers persist across API restarts, respect the size limit and can be discarded', async t => {
  const { mkdtemp, rm } = await import('node:fs/promises')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')
  const { previewFiles } = await import('../src/api/previewFiles.js')
  const dir = await mkdtemp(join(tmpdir(), 'preview-cache-test-'))
  t.after(() => rm(dir, {recursive:true, force:true}))
  const disk = previewFiles(dir, 10)
  await disk.save('hub/file.mp4', Buffer.from('video'))
  const cache = packPreviewCache(async () => { throw Error('offline') }, 10, previewFiles(dir, 10))
  assert.equal((await cache.bytes('hub/file.mp4')).toString(), 'video')
  await disk.save('large', Buffer.alloc(11))
  assert.equal(await disk.read('large'), undefined)
  await disk.remove('hub/file.mp4')
  assert.equal(await disk.read('hub/file.mp4'), undefined)
})
