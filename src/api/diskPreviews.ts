import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { Readable } from 'node:stream'
import { WebError } from './client.js'

const endpoint = 'https://cloud-api.yandex.net/v1/disk/resources'
const unavailable = () => new WebError('Не удалось получить доступ к превью на Яндекс Диске', 502)

function previewName(key: string) {
  // Existing bare UUIDs still belong to the original app folder.
  const shared = key.startsWith('hub/')
  const name = shared ? key.slice(4) : key
  if (!/^[a-f0-9-]{36}\.(gif|mp4|webm|png|jpeg|webp)$/.test(name)) throw unavailable()
  return name
}

function localFile(key: string) {
  const name = previewName(key)
  const root = process.env.HUB_PREVIEW_DIR
  return root && key.startsWith('hub/') ? join(root, 'hub', name) : undefined
}

async function resource(key: string, operation: 'upload' | 'download' | 'remove') {
  const name = previewName(key)
  const shared = key.startsWith('hub/')
  const token = shared ? process.env.HUB_PREVIEW_FOLDER_TOKEN : process.env.HUB_DISK_TOKEN
  const folder = shared ? 'disk:/Все файлы (HUBCommunityRU)/00_Превью/' : 'app:/'
  if (!token) throw new WebError('Подключи доступ к папке 00_Превью на Яндекс Диске', 503)
  const remove = operation === 'remove'
  const url = new URL(endpoint + (remove ? '' : '/' + operation))
  url.searchParams.set('path', folder + name)
  const response = await fetch(url, {
    method: remove ? 'DELETE' : 'GET', redirect: 'error',
    headers: { authorization: 'OAuth ' + token }, signal: AbortSignal.timeout(10000),
  }).catch(() => { throw unavailable() })
  if (response.status === 401) throw new WebError('Яндекс Диск отклонил токен. Обнови подключение.', 503)
  if (response.status === 507) throw new WebError('На Яндекс Диске не хватает места.', 507)
  if (shared && response.status === 403) throw new WebError('Нет доступа к папке HUBCommunityRU / 00_Превью', 403)
  if (response.status === 404) throw new WebError('Превью не найдено на Диске', 404)
  if (!response.ok) throw unavailable()
  if (remove) return ''
  const data = await response.json().catch(() => null)
  if (!data || typeof data !== 'object' || !('href' in data) || typeof data.href !== 'string' || !data.href.startsWith('https://')) throw unavailable()
  return data.href
}

export async function uploadPreview(bytes: Buffer, mime: string) {
  const key = 'hub/' + randomUUID() + '.' + mime.split('/')[1]
  const file = localFile(key)
  if (!file) return uploadToDisk(key, bytes, mime)
  const tmp = file + '.part'
  try {
    await mkdir(dirname(file), { recursive: true, mode: 0o700 })
    await writeFile(tmp, bytes, { flag: 'wx', mode: 0o600, flush: true })
    await rename(tmp, file)
  } catch {
    await rm(tmp, { force: true }).catch(() => {})
    throw new WebError('Не удалось сохранить превью на сервере', 503)
  }
  // Await the backup so a discarded upload cannot race an unfinished PUT.
  await uploadToDisk(key, bytes, mime).catch(() => console.warn('Не удалось создать резервную копию превью', key))
  return key
}

async function uploadToDisk(key: string, bytes: Buffer, mime: string) {
  // Retry only the request for a signed URL, never repeat a PUT with unknown outcome.
  const url = await resource(key, 'upload').catch(error => {
    if (error instanceof WebError && error.status === 502) return resource(key, 'upload')
    throw error
  }).catch(error => {
    if (error instanceof WebError && error.status === 502)
      throw new WebError('Не удалось начать загрузку на Яндекс Диск. Попробуй ещё раз.', 502)
    throw error
  })
  const result = await fetch(url, {
    method: 'PUT', headers: { 'content-type': mime }, body: new Uint8Array(bytes),
    signal: AbortSignal.timeout(180000), redirect: 'error',
  }).catch(error => {
    if (error?.name === 'TimeoutError') throw new WebError('Яндекс Диск не принял файл за 3 минуты. Попробуй ещё раз.', 504)
    throw new WebError('Связь с Яндекс Диском прервалась. Пак не сохранён. Повтори загрузку.', 502)
  })
  if (result.status === 507) throw new WebError('На Яндекс Диске не хватает места.', 507)
  if (result.status !== 201) throw new WebError('Яндекс Диск отклонил обложку (HTTP ' + result.status + '). Пак не сохранён.', 502)
  return key
}

export async function readPreview(key: string) {
  const file = localFile(key)
  if (file) {
    const bytes = await readFile(file).catch(() => null)
    if (bytes?.length) return Readable.from(bytes)
  }
  try {
    return await openPreview(key, 3500)
  } catch (error) {
    if (!(error instanceof WebError) || error.status !== 502) throw error
    return openPreview(key)
  }
}

async function openPreview(key: string, initialTimeout = 10000) {
  const url = await resource(key, 'download')
  // Retry a stalled storage host early without shortening the body transfer window.
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), initialTimeout)
  const result = await fetch(url, {
    signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
  }).catch(() => { throw unavailable() }).finally(() => clearTimeout(timer))
  if (!result.ok || !result.body) throw unavailable()
  return Readable.from(result.body)
}

// A cleanup failure must not make an already saved publication look unsuccessful.
export async function discardPreview(key: string) {
  const file = localFile(key)
  if (file) await rm(file, { force: true }).catch(() => console.warn('Не удалось удалить локальное превью', key))
  await resource(key, 'remove').catch(() => console.warn('Не удалось убрать старое превью HUB с Диска', key))
}
