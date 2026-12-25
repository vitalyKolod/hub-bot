import { execFile } from 'node:child_process'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import mongoose from 'mongoose'

const run = promisify(execFile)
const posters = mongoose.model('PackPoster', new mongoose.Schema({ _id: String, jpeg: Buffer }))
const pending = new Map<string, Promise<Buffer>>()

// Explicit demuxers keep uploaded media from being interpreted as playlists.
export async function makePoster(bytes: Buffer) {
  const magic = bytes.subarray(0, 8).toString('hex')
  const format = magic.endsWith('66747970') ? 'mov' : magic.startsWith('1a45dfa3') ? 'matroska'
    : magic.startsWith('47494638') ? 'gif' : magic.startsWith('ffd8ff') ? 'jpeg_pipe'
    : magic.startsWith('89504e47') ? 'png_pipe' : magic.startsWith('52494646') ? 'webp_pipe' : ''
  if (!format) throw new Error('Unsupported cover')
  const dir = await mkdtemp(join(tmpdir(), 'hub-poster-'))
  try {
    const file = join(dir, 'media')
    await writeFile(file, bytes)
    const { stdout } = await run('ffmpeg', ['-nostdin', '-v', 'error', '-threads', '1',
      '-filter_threads', '1', '-protocol_whitelist', 'file', '-f', format, '-i', file,
      '-map', '0:v:0', '-frames:v', '1', '-an', '-vf',
      "scale='min(640,iw)':'min(360,ih)':force_original_aspect_ratio=decrease",
      '-threads', '1', '-q:v', '5', '-f', 'image2pipe', '-c:v', 'mjpeg', 'pipe:1'],
    { encoding: 'buffer', timeout: 8000, killSignal: 'SIGKILL', maxBuffer: 256 * 1024 })
    if (!stdout.length) throw new Error('Empty frame')
    return stdout
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export function packPoster(key: string, load: () => Promise<Buffer>) {
  const active = pending.get(key)
  if (active) return active
  const job = (async () => {
    const saved = await posters.findById(key)
    if (saved?.jpeg) return saved.jpeg
    const jpeg = await makePoster(await load())
    await posters.updateOne({ _id: key }, { $set: { jpeg } }, { upsert: true })
    return jpeg
  })().finally(() => pending.delete(key))
  pending.set(key, job)
  return job
}

export async function removePoster(key: string) {
  await posters.deleteOne({ _id: key })
}
