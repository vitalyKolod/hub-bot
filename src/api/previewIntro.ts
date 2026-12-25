import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { previewFiles } from './previewFiles.js'

const run = promisify(execFile)
const formats: Record<string, string> = {
  'video/mp4': 'mov', 'video/webm': 'matroska', 'image/gif': 'gif', 'image/webp': 'webp_pipe',
}

// A self-contained, seekable clip. Truncated MP4 blobs are not portable across mobile browsers.
export async function makeIntro(bytes: Buffer, format: string) {
  const dir = await mkdtemp(join(tmpdir(), 'hub-intro-'))
  try {
    const input = join(dir, 'media')
    const output = join(dir, 'start.mp4')
    await writeFile(input, bytes)
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', '-threads', '1', '-filter_threads', '1', '-protocol_whitelist', 'file',
      '-f', format, '-i', input, '-map', '0:v:0', '-an', '-map_metadata', '-1', '-t', '3',
      '-vf', "fps=20,scale='min(iw,512)':'min(ih,288)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-c:v', 'libx264', '-threads', '1', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
      '-crf', '26', '-maxrate', '420k', '-bufsize', '480k', '-movflags', '+faststart', output,
    ], { timeout: 8000, killSignal: 'SIGKILL' })
    const clip = await readFile(output)
    if (clip.length > 0 && clip.length <= 256 * 1024) return clip
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}

export function previewIntros(files: ReturnType<typeof previewFiles>, encode = makeIntro) {
  const pending = new Map<string, Promise<Buffer | undefined>>()
  const name = (key: string) => 'intro-v1:' + key
  let queue = Promise.resolve()
  async function get(key: string, mime: string, load: () => Promise<Buffer>) {
    if (!Object.hasOwn(formats, mime)) return
    const saved = await files.read(name(key))
    if (saved) return saved.length > 1 ? saved : undefined
    const existing = pending.get(key)
    if (existing) return existing
    // Serialize cold conversions and cap the queue. Full playback remains available under load.
    if (pending.size >= 6) return
    const job = queue.then(async () => {
      const bytes = await load()
      const clip = await encode(bytes, formats[mime]).catch(() => undefined)
      // Cache unsupported media for this immutable upload to avoid repeated transcoding.
      await files.save(name(key), clip ?? Buffer.alloc(1))
      return clip
    }).finally(() => pending.delete(key))
    pending.set(key, job)
    queue = job.then(() => {}, () => {})
    return job
  }
  return { get, remove: (key: string) => files.remove(name(key)) }
}
