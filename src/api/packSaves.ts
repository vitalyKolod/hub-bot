import { WebError } from './client.js'

type Result = { id: string; version?: Date }
type Status = { pending: true } | Result | { error: WebError }

// Same single API process as chunkUploads. Keep only status, never the cover bytes.
export function packSaves() {
  const jobs = new Map<string, Status>()
  function status(uid: number, id: string) {
    const job = jobs.get(uid + ':' + id)
    if (!job) throw new WebError('Статус загрузки недоступен. Проверь список паков перед повтором.', 404)
    if ('error' in job) throw job.error
    return job
  }
  function start(uid: number, id: string, save: () => Promise<Result>) {
    const key = uid + ':' + id
    if (jobs.has(key)) return status(uid, id)
    jobs.set(key, { pending: true })
    void save().then(result => jobs.set(key, result), error => {
      jobs.set(key, { error: error instanceof WebError ? error :
        new WebError('Не удалось сохранить пак. Проверь список паков перед повтором.', 500) })
    }).finally(() => setTimeout(() => jobs.delete(key), 300000).unref())
    return status(uid, id)
  }
  // Fast database saves can finish in the initial response. Slow Disk jobs keep polling.
  async function startFast(uid: number, id: string, save: () => Promise<Result>) {
    let finish!: () => void
    const completed = new Promise<void>(resolve => { finish = resolve })
    const current = start(uid, id, () => {
      const result = save()
      void result.then(finish, finish)
      return result
    })
    if (!('pending' in current)) return current
    let timer: NodeJS.Timeout | undefined
    await Promise.race([completed, new Promise(resolve => { timer = setTimeout(resolve, 120) })])
    clearTimeout(timer)
    return status(uid, id)
  }
  return { start, startFast, status }
}
