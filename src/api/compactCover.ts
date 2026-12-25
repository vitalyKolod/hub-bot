import { execFile } from 'node:child_process'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile)
let encoding = Promise.resolve()

// Only the silent library cover is transcoded. The linked pack is never fetched.
export async function compactCover(bytes: Buffer, mime: string) {
  if (mime !== 'video/mp4') return bytes
  const job = encoding.then(() => encode(bytes))
  encoding = job.then(() => {}, () => {})
  return job
}

async function encode(bytes: Buffer) {
  let dir: string | undefined
  try {
    dir = await mkdtemp(join(tmpdir(), 'hub-cover-'))
    const input = join(dir, 'input.mp4')
    const output = join(dir, 'preview.mp4')
    await writeFile(input, bytes)
    await run('ffmpeg', [
      '-nostdin', '-v', 'error', '-xerror', '-threads', '2', '-filter_threads', '2',
      '-protocol_whitelist', 'file', '-f', 'mov', '-i', input, '-map', '0:v:0', '-an', '-map_metadata', '-1',
      '-vf', "scale='min(768,iw)':'min(432,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
      '-c:v', 'libx264', '-threads', '2', '-pix_fmt', 'yuv420p', '-preset', 'veryfast',
      '-crf', '27', '-fpsmax', '24', '-maxrate', '1050k', '-bufsize', '2M', '-movflags', '+faststart', output,
    ], { timeout: 12000, killSignal: 'SIGKILL' })
    const { size } = await stat(output)
    if (size > 0 && size <= 50 * 1024 * 1024) return await readFile(output)
  } catch {
    // Missing encoder, unsupported video or timeout: the original is still valid.
    return bytes
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
  return bytes
}
