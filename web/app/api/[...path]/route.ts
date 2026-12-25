import { request } from 'node:https'
import { Readable } from 'node:stream'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function proxy(req: Request): Promise<Response> {
  const { pathname, search } = new URL(req.url)
  const ca = process.env.HUB_API_CA
  const unavailable = () => Response.json(
    { error: { message: 'Сервер ХАБ временно недоступен. Попробуй позже.' } },
    { status: 503, headers: { 'cache-control': 'no-store' } },
  )
  if (!ca || !pathname.startsWith('/api/')) return unavailable()
  const headers: Record<string, string> = {}
  for (const key of ['authorization', 'content-type', 'origin']) {
    const value = req.headers.get(key)
    if (value) headers[key] = value
  }
  headers.cookie = (req.headers.get('cookie') || '').split(/;\s*/)
    .filter((pair) => /^__Host-hub_(login|session)=/.test(pair)).join('; ')
  const body = req.method === 'POST' ? Buffer.from(await req.arrayBuffer()) : undefined
  return new Promise((resolve) => {
    const upstream = request({
      hostname: process.env.HUB_API_HOST || '186.246.7.84',
      port: 8443,
      path: pathname + search,
      method: req.method,
      ca: Buffer.from(ca, 'base64'),
      headers,
      timeout: pathname === '/api/admin/tutorials/analyze' ? 250000 : 45000,
    }, (res) => {
      const out = new Headers({ 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' })
      for (const key of ['content-type', 'content-disposition', 'x-hub-more', 'x-frame-options', 'referrer-policy']) {
        const value = res.headers[key]
        if (typeof value === 'string') out.set(key, value)
      }
      for (const cookie of res.headers['set-cookie'] || []) out.append('set-cookie', cookie)
      if (res.statusCode === 204) res.resume()
      const stream = res.statusCode === 204 ? null : Readable.toWeb(res) as ReadableStream
      resolve(new Response(stream, { status: res.statusCode, headers: out }))
    })
    upstream.on('timeout', () => upstream.destroy())
    upstream.on('error', () => resolve(unavailable()))
    upstream.end(body)
  })
}

export { proxy as GET, proxy as POST }
