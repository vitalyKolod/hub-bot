import { authHeader } from './telegram'
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: authHeader(), ...init?.headers },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok || !body)
    throw new Error(
      response.status === 401
        ? 'Сессия истекла. Открой HUB заново в Telegram.'
        : body?.error?.message || 'Нет связи с HUB. Попробуй ещё раз.',
    )
  return body.data
}
