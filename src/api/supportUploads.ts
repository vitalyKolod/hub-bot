import type { IncomingMessage } from 'node:http'
import { InputFile } from 'grammy'
import { WebError } from './client.js'

const partSize = 3 * 1024 * 1024
type Upload = { id: string; parts: Map<number, Buffer> }

// The single API process keeps one unfinished attachment per user, for at most three minutes.
export function chunkUploads(limit: number, maxUsers: number) {
  const pending = new Map<number, Upload>()
  return {
    async receive(uid: number, id: string, index: number, request: IncomingMessage) {
      const buffers: Buffer[] = []
      let size = 0
      for await (const chunk of request) {
        size += chunk.length
        if (size > Math.min(partSize, limit - index * partSize)) throw new WebError('Слишком большой файл')
        buffers.push(chunk)
      }
      if (!size) throw new WebError('Пустой файл')
      let upload = pending.get(uid)
      if (!upload || upload.id !== id) {
        if (!upload && pending.size >= maxUsers) throw new WebError('Загрузка занята. Попробуй чуть позже', 503)
        const entry: Upload = { id, parts: new Map() }
        pending.set(uid, entry)
        setTimeout(() => {
          if (pending.get(uid) === entry) pending.delete(uid)
        }, 180000).unref()
        upload = entry
      }
      upload.parts.set(index, Buffer.concat(buffers))
    },
    take(uid: number, file: { upload: string; name: string; size: number }, retain = false) {
      const upload = pending.get(uid)
      if (!upload || upload.id !== file.upload || typeof file.name !== 'string' ||
          !Number.isInteger(file.size) || file.size < 1 || file.size > limit)
        throw new WebError('Загрузи файл ещё раз')
      const parts: Buffer[] = []
      for (let offset = 0; offset < file.size; offset += partSize) {
        const part = upload.parts.get(parts.length)
        if (!part || part.length !== Math.min(partSize, file.size - offset))
          throw new WebError('Файл загрузился не полностью')
        parts.push(part)
      }
      if (!retain) pending.delete(uid)
      return Buffer.concat(parts)
    },
  }
}

export function supportUploads(limit = 8 * 1024 * 1024, videoOnly = false) {
  const chunks = chunkUploads(limit, 16)
  return {
    receive: chunks.receive,
    take(uid: number, file: { upload: string; name: string; size: number }, retain = false) {
      const bytes = chunks.take(uid, file, retain)
      if (videoOnly && bytes.toString('ascii', 4, 8) !== 'ftyp') throw new WebError('Выбери видео в формате MP4')
      return new InputFile(bytes, file.name.replace(/[^\p{L}\d ._-]/gu, '_').slice(-100))
    },
  }
}
