import { authHeader } from './telegram'
export class HubError extends Error {
  constructor(
    public status: number,
    message: string,
    public botUrl?: string,
  ) {
    super(message)
  }
}
export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: authHeader(), ...init?.headers },
  })
  const body = await response.json().catch(() => null)
  if (!response.ok || !body)
    throw new HubError(
      response.status,
      response.status === 401
        ? 'Сессия истекла. Открой HUB заново в Telegram.'
        : body?.error?.message || 'Нет связи с HUB. Попробуй ещё раз.',
      body?.error?.botUrl,
    )
  return body.data
}
