import type { NextRequest } from 'next/server'
import { GET as apiProxy } from './app/api/[...path]/route'

export const config = { matcher: '/admin/:path*' }

export async function proxy(request: NextRequest) {
  // Telegram Mini Apps supply their identity only after hydration. The shell
  // checks that identity and each protected API independently checks permissions.
  const remote = !!process.env.HUB_API_CA || !!process.env.VERCEL
  const name = remote ? '__Host-hub_session' : 'hub_session'
  const session = request.cookies.get(name)
  if (!session) return
  const target = remote ? 'https://hub.invalid' : process.env.API_PROXY_TARGET || 'http://127.0.0.1:3001'
  const check = new Request(new URL('/api/admin/session', target), {
    headers: { authorization: 'HubBrowser', cookie: name + '=' + session.value },
    cache: 'no-store', redirect: 'error',
  })
  const response = await (remote ? apiProxy(check) : fetch(check)).catch(() => null)
  if (!response) return
  await response.text()
  if (response.status !== 403) return
  return new Response(`<!doctype html><html lang="ru"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>404 · Страница не найдена</title>
    <body style="margin:0;background:#101010;color:#fafafa;font:16px system-ui;display:grid;place-items:center;min-height:100dvh;text-align:center">
    <main><strong style="font-size:64px">404</strong><h1 style="font-size:22px">Страница не найдена</h1>
    <a style="color:#ff8838" href="/">На главную</a></main></body></html>`, {
    status: 404, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store' },
  })
}
