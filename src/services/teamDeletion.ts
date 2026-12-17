import { randomBytes } from 'node:crypto'

export const deletionWarning = 'Все участники потеряют доступ. Если у команды есть подписки, они удалятся вместе с командой без возврата средств. Восстановить команду и подписки нельзя.'
export const delayMs = 5000
const pending = new Map<string, { token: string; ready: number; final: boolean }>()

export function deletionKey(channel: 'web' | 'bot', admin: boolean, uid: number, teamId: string) {
  return [channel, admin ? 'admin' : 'owner', uid, teamId].join(':')
}

export function startDeletion(key: string) {
  const request = { token: randomBytes(8).toString('hex'), ready: Date.now() + delayMs, final: false }
  pending.set(key, request)
  setTimeout(() => {
    if (pending.get(key) === request) pending.delete(key)
  }, 600000).unref()
  return request.token
}

export function currentDeletion(key: string, token: unknown) {
  const request = pending.get(key)
  return request && request.token === token ? request : undefined
}

export function advanceDeletion(key: string, token: unknown, action: 'confirm' | 'delete' | 'cancel') {
  const request = currentDeletion(key, token)
  if (!request) return false
  if (action === 'cancel') return pending.delete(key)
  if (Date.now() < request.ready) return false
  if (action === 'confirm' && !request.final) {
    request.final = true
    request.token = randomBytes(8).toString('hex')
    return request.token
  }
  return action === 'delete' && request.final && pending.delete(key)
}
