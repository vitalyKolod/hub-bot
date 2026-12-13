import assert from 'node:assert/strict'
import test from 'node:test'
import { Api } from 'grammy'
import mongoose from 'mongoose'
import { UserModel } from '../src/models/User.js'
import { sendLoginCode, hubKeyboard } from '../src/handlers/browserLogin.js'
import { browserRoutes, browserUser } from '../src/api/auth/browser.js'
import { beginLogin, issueCode, redeemCode } from '../src/services/browserLogin.service.js'
import { TelegramWebAppAuthError } from '../src/api/auth/telegramWebAppAuth.js'

process.env.MINI_APP_URL = 'https://hub.example.org/'
const Login = mongoose.model('HubLoginChallenge')
const api = new Api('123456:unit-test')
test('the notification opens the common Mini App without account credentials', () => {
  assert.deepEqual(hubKeyboard().inline_keyboard[0][0], {
    text: 'Открыть ХАБ',
    web_app: { url: process.env.MINI_APP_URL },
  })
})
test('browser auth requires the configured origin on writes and a session on reads', async () => {
  const request: any = {
    method: 'POST',
    socket: {},
    headers: { authorization: 'HubBrowser', origin: 'https://other.invalid' },
  }
  await assert.rejects(browserRoutes(api)('/api/auth/start', request, {} as any), { status: 403 })
  await assert.rejects(browserUser(request), { status: 403 })
  request.method = 'GET'
  await assert.rejects(browserUser(request), TelegramWebAppAuthError)
})
test('the public bot ticket is separate from the browser secret and cannot replace it', async (t) => {
  let saved: any
  t.mock.method(Login as any, 'create', async (entry: any) => {
    saved = entry
  })
  const challenge = await beginLogin()
  assert.equal(challenge.ticket, saved.ticket)
  assert.equal(JSON.stringify(saved).includes(challenge.secret), false)
  assert.match('web_' + challenge.ticket, /^[\w-]{1,64}$/)
  t.mock.method(Login as any, 'findOneAndDelete', async (query: any) => {
    assert.notEqual(query.ticket, saved.ticket)
    assert.ok(query.expiresAt.$gt instanceof Date)
    assert.equal(query.attempts.$lt, 5)
    return null
  })
  t.mock.method(Login as any, 'findOneAndUpdate', async () => null)
  t.mock.method(Login as any, 'exists', async () => null)
  assert.equal((await redeemCode(challenge.ticket, '100001', api.token)).status, 'expired')
})
test('only registered users receive a code in a private bot conversation', async (t) => {
  const lookup = t.mock.method(UserModel as any, 'exists', async (q: any) => {
    assert.equal(q.reg, 'done')
    return null
  })
  await sendLoginCode({ chat: { id: -42, type: 'group' }, from: { id: 42 } } as any, 'ticket')
  assert.equal(lookup.mock.callCount(), 0)
  assert.equal(await issueCode('ticket', 42, api.token), null)
})
test('the bot keeps only a keyed proof and protects the code message', async (t) => {
  t.mock.method(UserModel as any, 'exists', async () => true)
  let stored: any
  t.mock.method(Login as any, 'findOneAndUpdate', async (q: any, patch: any) => {
    assert.equal(q.telegramId, null)
    stored = patch.$set
    return { expiresAt: new Date(Date.now() + 60000) }
  })
  const reply = t.mock.fn(async () => {})
  await sendLoginCode({ chat: { id: 42, type: 'private' }, from: { id: 42 }, api, reply } as any, 'ticket')
  const [text, opts] = reply.mock.calls[0].arguments as any[]
  assert.match(text, /<code>\d{6}<\/code>/)
  assert.equal(opts.protect_content, true)
  assert.equal(stored.telegramId, 42)
  assert.match(stored.proof, /^[0-9a-f]{64}$/)
  assert.equal('code' in stored, false)
})
