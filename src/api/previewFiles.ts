import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

// Disk is authoritative. Only immutable cover keys enter this bounded, private cache.
export function previewFiles(dir = join(homedir(), '.cache', 'hub-previews'), limit = 512 * 1024 * 1024) {
  const path = (key: string) => join(dir, createHash('sha256').update(key).digest('hex'))
  let cleanup = Promise.resolve()
  async function trim() {
    const files = []
    let size = 0
    for (const name of await readdir(dir)) {
      if (!/^[a-f0-9]{64}$/.test(name)) continue
      const file = join(dir, name)
      const info = await stat(file).catch(() => null)
      if (!info?.isFile()) continue
      size += info.size
      files.push({file, size: info.size, time: info.atimeMs})
    }
    for (const item of files.sort((a,b) => a.time - b.time)) {
      if (size <= limit) break
      await rm(item.file, { force: true })
      size -= item.size
    }
  }
  async function save(key: string, bytes: Buffer) {
    if (!bytes.length || bytes.length > limit) return
    const tmp = join(dir, randomUUID())
    try {
      await mkdir(dir, {recursive:true, mode:0o700})
      await writeFile(tmp, bytes, { mode:0o600, flag:'wx' })
      await rename(tmp, path(key))
      cleanup = cleanup.then(trim).catch(() => {})
      await cleanup
    } catch {
      await rm(tmp, {force:true}).catch(() => {})
    }
  }
  return {
    save,
    read: (key: string) => readFile(path(key)).catch(() => undefined),
    remove: (key: string) => rm(path(key), {force:true}).catch(() => {}),
  }
}
