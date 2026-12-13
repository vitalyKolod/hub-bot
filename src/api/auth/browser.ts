import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Api } from 'grammy'
import {
  beginLogin,
  cancelLogin,
  loginSeconds,
  redeemCode,
  revokeSession,
  sessionOwner,
  sessionSeconds,
} from '../../services/browserLogin.service.js'
import { readJson, sendJson, methodNotAllowed } from '../http.js'
import { WebError } from '../client.js'
import { TelegramWebAppAuthError } from './telegramWebAppAuth.js'

type Key = 'login' | 'session'
function name(key: Key, local: boolean) {
  return (local ? '' : '__Host-') + 'hub_' + key
}
function cookie(key: Key, value: string, age: number, local: boolean) {
  return (
    name(key, local) +
    '=' +
    value +
    '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' +
    age +
    (local ? '' : '; Secure')
  )
}
function get(req: IncomingMessage, key: Key, local: boolean) {
  const item = req.headers.cookie
    ?.split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(name(key, local) + '='))
  const value = item?.split('=')[1]
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined
}
function localBrowser(req: IncomingMessage) {
  return (
    process.env.NODE_ENV !== 'production' &&
    /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(
      process.env.HUB_WEB_ORIGIN || process.env.MINI_APP_URL || '',
    ) &&
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress || '')
  )
}
function origin(req: IncomingMessage, local: boolean) {
  const raw = process.env.HUB_WEB_ORIGIN || process.env.MINI_APP_URL
  if (!raw || (!local && !raw.startsWith('https://')))
    throw new WebError('Для входа нужен адрес кабинета ХАБ', 503)
  if (
    req.headers.authorization !== 'HubBrowser' ||
    (req.method !== 'GET' && req.headers.origin !== new URL(raw).origin)
  )
    throw new WebError('Открой сайт ХАБ заново', 403)
}
export async function browserUser(req: IncomingMessage) {
  const local = localBrowser(req)
  origin(req, local)
  const credential = get(req, 'session', local)
  const id = credential && (await sessionOwner(credential))
  if (!id) throw new TelegramWebAppAuthError('Browser session expired')
  return { user: { id, first_name: 'ХАБ', photo_url: undefined }, authDate: new Date() }
}

export function browserRoutes(api: Api) {
  let username: string | undefined
  let windowEnd = 0,
    started = 0
  return async (path: string, req: IncomingMessage, res: ServerResponse) => {
    if (req.method !== 'POST') return methodNotAllowed(res, ['POST'])
    const local = localBrowser(req)
    origin(req, local)
    const session = get(req, 'session', local),
      login = get(req, 'login', local)
    const clear = cookie('login', '', 0, local)
    const done = (data: unknown) => sendJson(res, 200, { data })
    if (path === '/api/auth/logout' || path === '/api/auth/cancel') {
      if (login) await cancelLogin(login)
      if (path.endsWith('logout')) {
        if (session) await revokeSession(session)
        res.setHeader('Set-Cookie', [clear, cookie('session', '', 0, local)])
      } else res.setHeader('Set-Cookie', clear)
      return done({ ok: true })
    }
    if (path === '/api/auth/start') {
      if (Date.now() > windowEnd) {
        windowEnd = Date.now() + 60000
        started = 0
      }
      if (++started > 300) throw new WebError('Слишком много запросов. Повтори через минуту.', 429)
      username ||= (await api.getMe()).username
      const challenge = await beginLogin(login)
      res.setHeader('Set-Cookie', cookie('login', challenge.secret, loginSeconds, local))
      return done({
        url: 'https://t.me/' + username + '?start=web_' + challenge.ticket,
        issued: challenge.issued,
        expiresAt: challenge.expiresAt,
      })
    }
    if (path === '/api/auth/verify') {
      const code = (await readJson(req, 1024))?.code
      if (!login) throw new WebError('Срок входа истёк. Запроси новый код.', 410)
      if (typeof code !== 'string' || !/^\d{6}$/.test(code))
        throw new WebError('Введи шесть цифр из сообщения бота')
      const result = await redeemCode(login, code, api.token)
      if (result.status === 'restricted') {
        res.setHeader('Set-Cookie', clear)
        throw new WebError('Веб-версия пока доступна только администраторам.', 403)
      }
      if (result.status === 'waiting')
        throw new WebError('Открой бота и заверши регистрацию, чтобы получить код.')
      if (result.status === 'wrong') throw new WebError('Код не подошёл. Проверь цифры в сообщении бота.')
      if (result.status === 'expired') throw new WebError('Код больше не действует. Начни вход заново.', 410)
      if (session) await revokeSession(session)
      res.setHeader('Set-Cookie', [clear, cookie('session', result.credential, sessionSeconds, local)])
      return done({ ok: true })
    }
    throw new WebError('Не найдено', 404)
  }
}
