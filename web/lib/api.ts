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
        ? 'Сессия истекла. Открой ХАБ заново в Telegram.'
        : body?.error?.message || 'Не удалось подключиться к сервису «ХАБ». Попробуй ещё раз.',
      body?.error?.botUrl,
    )
  return body.data
}

export async function fetchFile(path: string, token?: string, signal?: AbortSignal) {
  const response = await fetch(path, {
    headers: { authorization: authHeader(), 'content-type': 'application/json' },
    method: token ? 'POST' : 'GET',
    body: token ? JSON.stringify({ token }) : undefined,
    signal,
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Не удалось загрузить файл')
  return response.blob()
}
