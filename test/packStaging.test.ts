import test from 'node:test'
import assert from 'node:assert/strict'
import { packStaging } from '../src/api/packStaging.js'

test('only the uploader can claim a pending cover once and closing cannot delete a claimed cover', async () => {
  const deleted: string[] = []
  const stage = packStaging(async bytes => bytes.toString(), async key => { deleted.push(key) })
  stage.start(1, 'a', Buffer.from('old'), 'image/gif')
  stage.start(1, 'b', Buffer.from('new'), 'video/mp4')
  assert.throws(() => stage.claim(1, 'a'), /обложку/)
  assert.throws(() => stage.claim(2, 'b'), /обложку/)
  const saving = stage.claim(1, 'b')
  stage.cancel(1, 'b')
  assert.deepEqual(await saving, { diskPreview: 'new', mime: 'video/mp4' })
  assert.throws(() => stage.claim(1, 'b'), /обложку/)
  assert.deepEqual(deleted, ['old'])
})
test('Disk failures propagate to the save and cancelling while uploading cleans up', async () => {
  const deleted: string[] = []
  const stage = packStaging(async bytes => {
    if (!bytes.length) throw Error('Disk unavailable')
    return 'temp'
  }, async key => { deleted.push(key) })
  stage.start(1, 'a', Buffer.alloc(0), 'image/gif')
  await assert.rejects(stage.claim(1,'a'), /Disk unavailable/)
  stage.start(1, 'b', Buffer.alloc(1), 'image/gif')
  stage.cancel(1,'b')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(deleted, ['temp'])
})
