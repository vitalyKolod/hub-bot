import test from 'node:test'
import assert from 'node:assert/strict'
import { createApiServer } from '../src/api/server.js'
import { UserModel } from '../src/models/User.js'
import { TutorialLessonModel, TutorialSettingsModel, TutorialTopicModel } from '../src/models/Tutorial.js'
import { tutorialScreen } from '../src/screens/tutorials.js'

test('tutorials protect drafts, check editors and share publication status with Telegram', async t => {
  process.env.ADMIN_IDS = '10101'
  const id = '507f1f77bcf86cd799439011'
  const lesson = { _id: id, title: 'Урок', published: false, mediaType: 'video', mediaFileId: 'private-id' }
  t.mock.method(UserModel, 'findOne', async () => ({ reg: 'done' }))
  t.mock.method(TutorialSettingsModel, 'exists', async () => true)
  t.mock.method(TutorialTopicModel, 'find', () => ({ sort: () => ({ lean: async () => [{ _id: id, title: 'Тема' }] }) }))
  const visible = (filter: { published?: boolean }) => !filter.published || lesson.published
  t.mock.method(TutorialLessonModel, 'find', filter => ({ sort: () => ({ lean: async () => visible(filter) ? [lesson] : [] }) }))
  t.mock.method(TutorialLessonModel, 'findOne', filter => ({ lean: async () => visible(filter) ? lesson : null }))
  t.mock.method(TutorialLessonModel, 'updateOne', async (_, update) => {
    lesson.published = update.published
    return { matchedCount: 1 }
  })
  const server = createApiServer({ botToken: '123456:test', allowDevAuth: true, port: 0 })
  await new Promise<void>(ready => server.listen(0, '127.0.0.1', ready))
  t.after(() => server.close())
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const request = (path: string, body?: unknown, uid = 20202) => fetch('http://127.0.0.1:' + address.port + '/api/' + path, {
    method: body ? 'POST' : 'GET', body: JSON.stringify(body), headers: { authorization: 'dev ' + uid },
  })
  const change = { id, kind: 'lesson', action: 'publish', published: true }
  assert.equal((await request('admin/tutorials')).status, 403)
  assert.equal((await request('admin/tutorials/change', change)).status, 403)
  assert.equal((await request('admin/tutorials', {})).status, 403)
  assert.equal((await request('tutorials/' + id + '/media')).status, 404)
  assert.deepEqual((await (await request('tutorials')).json()).data, [])
  assert.equal((await (await request('admin/tutorials', undefined, 10101)).json()).data[0].lessons[0].published, false)
  assert.equal((await request('admin/tutorials/change', change, 10101)).status, 200)
  const data = (await (await request('tutorials')).json()).data
  assert.equal(data[0].lessons[0].title, 'Урок')
  assert.equal(data[0].lessons[0].mediaFileId, undefined)
  assert.equal((await tutorialScreen(20202, id)).video, lesson.mediaFileId)
  assert.equal((await request('admin/tutorials/change', { ...change, published: false }, 10101)).status, 200)
  assert.equal((await tutorialScreen(20202, id)).video, undefined)
})

test('chapters parse pasted timestamps and reject unordered or invalid timecodes', async () => {
  const { parseTimecodes } = await import('../src/api/tutorials.js')
  assert.deepEqual(parseTimecodes('0:00 Начало\n\n1:02:03 Конец'), [
    { seconds: 0, title: 'Начало' }, { seconds: 3723, title: 'Конец' },
  ])
  for (const bad of ['0:61 Тема', '0:10 Тема\n0:09 Раньше', '0:00 Без\n0:00 Повтор', '1:11'])
    assert.throws(() => parseTimecodes(bad))
})

test('reordering lessons checks membership, duplicates and stale order before saving', async t => {
  const { changeTutorial } = await import('../src/api/tutorials.js')
  const [topicId, a, b, c] = [1,2,3,4].map(n => String(n).padStart(24, '0'))
  const previous = [a,b,c]
  t.mock.method(TutorialLessonModel, 'find', ({topicId: parent}) => {
    assert.equal(parent, topicId)
    return { sort: () => ({ lean: async () => previous.map(_id => ({_id})) }) }
  })
  const write = t.mock.method(TutorialLessonModel, 'bulkWrite', async operations => {
    assert.deepEqual(operations.map((op: {updateOne:{filter:{_id:string}}}) => op.updateOne.filter._id), [c,a,b])
    return { matchedCount: 3 }
  })
  const request = { action:'reorder', kind:'lesson', topicId, previous, ids:[c,a,b] }
  for (const patch of [{ ids:[a,a,b] }, { ids:[topicId,a,b] }, { previous:[b,c,a] }, { ids:[a] }])
    await assert.rejects(changeTutorial({...request, ...patch}))
  assert.equal(write.mock.callCount(), 0)
  await changeTutorial(request)
  assert.equal(write.mock.callCount(), 1)
})

test('replacing a video keeps the lesson and its position, a failed upload keeps old media', async t => {
  const { uploadTutorial } = await import('../src/api/tutorials.js')
  const id = '507f1f77bcf86cd799439011'
  const topicId = '507f1f77bcf86cd799439012'
  t.mock.method(TutorialTopicModel, 'findById', () => ({ lean: async () => ({ _id: topicId }) }))
  t.mock.method(TutorialLessonModel, 'exists', async () => true)
  const changes: unknown[] = []
  t.mock.method(TutorialLessonModel, 'updateOne', async (filter, change) => {
    changes.push({ filter, change })
    return { matchedCount: 1 }
  })
  const uploads = { take: () => ({}) } as unknown as Parameters<typeof uploadTutorial>[2]
  const body = { lessonId: id, title: 'Урок', topicId, description: '', published: true,
    timecodes: '0:00 Начало\n0:07 Меню', file: { upload: 'test', name: 'video.mp4', size: 1500 } }
  const api = (fail: boolean) => ({ sendVideo: async () => {
    if (fail) throw Error()
    return { video: { file_id: 'new-id' } }
  } }) as unknown as Parameters<typeof uploadTutorial>[0]
  await assert.rejects(uploadTutorial(api(true), 1, uploads, body), /передать видео/)
  assert.equal(changes.length, 0)
  assert.deepEqual(await uploadTutorial(api(false), 1, uploads, body), { id })
  assert.deepEqual(changes, [{ filter: { _id: id, topicId }, change: { $set: {
    title: body.title, description: '', published: true, mediaFileId: 'new-id', mediaSize: 1500,
    mediaType: 'video', chapters: [{ seconds: 0, title: 'Начало' }, { seconds: 7, title: 'Меню' }],
  } } }])
})
