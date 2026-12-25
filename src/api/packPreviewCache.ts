import { Readable } from 'node:stream'
import type { previewFiles } from './previewFiles.js'
import { readPreview } from './diskPreviews.js'

// Called only after libraryRoutes checks access. Each replacement gets a new Disk key.
export function packPreviewCache(load = readPreview, limit = 64 * 1024 * 1024, disk?: ReturnType<typeof previewFiles>) {
  const files = new Map<string, Buffer>()
  const pending = new Map<string, Promise<Buffer>>()
  let used = 0
  function remember(key: string, file: Buffer, persist = true) {
    if (persist) void disk?.save(key, file)
    if (files.has(key) || !file.length || file.length > limit) return
    for (const [old, bytes] of files) {
      if (used + file.length <= limit) break
      used -= bytes.length
      files.delete(old)
    }
    files.set(key, file)
    used += file.length
  }
  // The browser consumes a complete blob. Finishing the shared transfer independently
  // prevents a cancelled hover from blocking every later reader of the same key.
  async function download(key: string) {
    const local = await disk?.read(key)
    if (local?.length) {
      remember(key, local, false)
      return local
    }
    const parts: Buffer[] = []
    let size = 0
    for await (const chunk of await load(key)) {
      size += chunk.length
      if (size > 50 * 1024 * 1024) throw new Error('Preview exceeds upload limit')
      parts.push(chunk)
    }
    const bytes = Buffer.concat(parts, size)
    remember(key, bytes)
    return bytes
  }
  async function bytes(key: string) {
    const cached = files.get(key)
    if (cached) return cached
    let job = pending.get(key)
    if (!job) {
      job = download(key).finally(() => pending.delete(key))
      pending.set(key, job)
    }
    return job
  }
  async function read(key: string) {
    return Readable.from([await bytes(key)])
  }
  return { read, remember, bytes }
}
