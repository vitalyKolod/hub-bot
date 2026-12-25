import { WebError } from './client.js'
import { discardPreview, uploadPreview } from './diskPreviews.js'

// A cover belongs exclusively to its editor until a save claims it.
export function packStaging(upload = uploadPreview, discard = discardPreview) {
  type Cover = { mime: string; diskPreview: string }
  const pending = new Map<number, { id: string; cover: Promise<Cover>; timer: NodeJS.Timeout }>()
  function remove(uid: number, id: string) {
    const item = pending.get(uid)
    if (!item || item.id !== id) return
    clearTimeout(item.timer)
    pending.delete(uid)
    return item.cover
  }
  function cancel(uid: number, id: string) {
    void remove(uid, id)?.then(({ diskPreview }) => discard(diskPreview), () => {})
  }
  function start(uid: number, id: string, bytes: Buffer, mime: string) {
    const previous = pending.get(uid)
    if (previous) cancel(uid, previous.id)
    const cover = upload(bytes, mime).then(diskPreview => ({ diskPreview, mime }))
    // The editor may not submit until long after a failed transfer.
    void cover.catch(() => {})
    const timer = setTimeout(() => cancel(uid, id), 15 * 60_000).unref()
    pending.set(uid, { id, cover, timer })
  }
  function claim(uid: number, id: string) {
    const cover = remove(uid, id)
    if (!cover) throw new WebError('Загрузи обложку ещё раз', 410)
    return cover
  }
  return { start, cancel, claim }
}
