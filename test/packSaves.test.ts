import test from 'node:test'
import assert from 'node:assert/strict'
import { packSaves } from '../src/api/packSaves.js'
import { WebError } from '../src/api/client.js'
import { orderedLinks, packDetailLinks } from '../web/lib/pack-links.js'

test('one save per ID, scoped by admin, with a persistent final result', async () => {
  const jobs = packSaves()
  let calls = 0
  const save = async () => { calls++; return { id: 'item' } }
  assert.deepEqual(jobs.start(1, 'a', save), {pending: true})
  assert.deepEqual(jobs.start(1, 'a', save), {pending: true})
  assert.throws(() => jobs.status(2, 'a'), /Статус/)
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(jobs.status(1, 'a'), {id:'item'})
  assert.deepEqual(jobs.start(1, 'a', save), {id:'item'})
  assert.equal(calls, 1)
})
test('Disk failure reaches the editor without losing the reason', async () => {
  const jobs = packSaves()
  jobs.start(1, 'a', async () => { throw new WebError('Нет места на Диске',507) })
  await new Promise(resolve => setImmediate(resolve))
  assert.throws(() => jobs.status(1,'a'), /Нет места/)
})
test('default link slots, reversed links and extras', () => {
  const source = { label: 'Источник', url: 'https://example.com' }
  const download = { label: 'Скачать', url: 'https://disk.yandex.ru' }
  const extra = { label: 'Шрифт', url: 'https://example.net' }
  assert.deepEqual(orderedLinks([download],true),[{label:'Источник',url:''}, download])
  assert.deepEqual(orderedLinks([extra,download,source]),[source,download,extra])
})
test('quick saves finish without a status request, slow ones remain available', async () => {
  const jobs = packSaves()
  assert.deepEqual(await jobs.startFast(1,'fast',async () => ({id:'saved'})), {id:'saved'})
  const slow = Promise.withResolvers<{id:string}>()
  assert.deepEqual(await jobs.startFast(1,'slow',() => slow.promise), {pending:true})
  slow.resolve({id:'later'})
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(jobs.status(1,'slow'), {id:'later'})
})

test('pack details keep all buttons with or without a shared download', () => {
  const source = { label: 'Источник', url: 'https://example.com' }
  const main = { label: 'Скачать', url: 'https://disk.yandex.ru' }
  const files = ['FullHD', '4K'].map(label => ({ label: 'Скачать ' + label + ' (Telegram)', url: '/api/library/' + label }))
  assert.deepEqual(packDetailLinks([...files, source, main]), { source, files: [main, ...files] })
  assert.deepEqual(packDetailLinks([source, ...files]), { source, files })
  assert.deepEqual(packDetailLinks([files[0]]), { source: undefined, files: [files[0]] })
  assert.deepEqual(packDetailLinks([source]), { source, files: [] })
})
