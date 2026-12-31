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
  // Only bound startup metadata. Never retry a submission, upload or payment here.
  const startup = ((!init?.method || init.method === 'GET') &&
    /^\/api\/(me|teams|products|library)(?:\?|$)/.test(path)) || path === '/api/auth/start'
  const controller = startup ? new AbortController() : undefined
  const cancel = () => controller?.abort()
  if (init?.signal?.aborted) cancel()
  else if (controller) init?.signal?.addEventListener('abort', cancel, { once: true })
  const timer = controller && setTimeout(cancel, 12000)
  let response: Response
  let body
  try {
    response = await fetch(path, {
      ...init,
      signal: controller?.signal ?? init?.signal,
      headers: { 'content-type': 'application/json', authorization: authHeader(), ...init?.headers },
    })
    body = await response.json().catch(() => null)
    if (controller?.signal.aborted) throw new Error()
  } catch (error) {
    if (controller?.signal.aborted && !init?.signal?.aborted)
      throw new HubError(408, 'Сервер долго не отвечает. Проверь соединение и попробуй ещё раз.')
    throw error
  } finally {
    clearTimeout(timer)
    init?.signal?.removeEventListener('abort', cancel)
  }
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
