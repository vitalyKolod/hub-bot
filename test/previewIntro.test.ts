import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { previewFiles } from '../src/api/previewFiles.js'
import { previewIntros } from '../src/api/previewIntro.js'

test('short previews share a cold conversion, survive a restart and expire with the cover', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'intro-test-'))
  t.after(() => rm(dir, {recursive: true, force: true}))
  const files = previewFiles(dir)
  let calls = 0
  const encode = async (data: Buffer, format: string) => {
    calls++
    assert.equal(format, 'mov')
    return data
  }
  const clips = previewIntros(files, encode)
  const load = async () => Buffer.from('video')
  const results = await Promise.all([1, 2, 3].map(() => clips.get('one', 'video/mp4', load)))
  assert.deepEqual(results.map(clip => clip?.toString()), ['video', 'video', 'video'])
  assert.equal(calls, 1)
  const cached = await previewIntros(files, encode).get('one', 'video/mp4', async () => { throw Error('offline') })
  assert.equal(cached?.toString(), 'video')
  await clips.remove('one')
  await clips.get('one', 'video/mp4', load)
  assert.equal(calls, 2)
  assert.equal(await clips.get('jpeg', 'image/jpeg', load), undefined)
  assert.equal(calls, 2)
})

test('temporary disk errors allow retry and unsupported covers do not loop', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'intro-test-'))
  t.after(() => rm(dir, {recursive: true, force: true}))
  let calls = 0
  const clips = previewIntros(previewFiles(dir), async () => { calls++; throw Error('unsupported') })
  await assert.rejects(clips.get('key', 'image/gif', async () => { throw Error('disk') }), /disk/)
  for (let i = 0; i < 2; i++) {
    assert.equal(await clips.get('key', 'image/gif', async () => Buffer.from('invalid')), undefined)
  }
  assert.equal(calls, 1)
})
