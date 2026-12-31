// Run explicitly against a disposable localhost MongoDB. All Telegram calls are intercepted.
import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import mongoose from 'mongoose'
import { Bot } from 'grammy'

test('browser, Telegram and CRM use the same registered identity', async (t) => {
  const port = Number(process.env.HUB_TEST_MONGO_PORT)
  assert.ok(
    Number.isInteger(port) && port > 0 && port < 65536,
    'Set HUB_TEST_MONGO_PORT to a local test instance',
  )
  const token = '123456:isolated-test'
  const origin = 'https://hub.test'
  Object.assign(process.env, {
    HUB_WEB_ADMINS_ONLY: 'false',
    MINI_APP_URL: origin,
    HUB_WEB_ORIGIN: origin,
    BOT_TOKEN: token,
    ADMIN_ID: '10001',
    ADMIN_IDS: '10001',
    ADMIN_GROUP_ID: '-10',
    CONTENT_GROUP_ID: '-11',
    SUPPORT_GROUP_ID: '-12',
    SUNDAY_SCREENS_GROUP_ID: '-13',
    PROP_WAITLIST_THREAD_ID: '14',
    PROP_STREAM_VERIFY_THREAD_ID: '15',
    LOG_GROUP_ID: '0',
    DISABLE_BACKGROUND_JOBS: 'true',
    PAYMENT_CARD: 'demo',
    PAYMENT_SBP: 'demo',
    PAYMENT_RECEIVER_NAME: 'demo',
  })
  const dbName = 'hub_login_test_' + randomUUID().replaceAll('-', '')
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + dbName, { serverSelectionTimeoutMS: 3000 })
  t.after(async () => {
    if (mongoose.connection.name === dbName) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  const { createApiServer } = await import('../src/api/server.js')
  const { registerHandlers } = await import('../src/bot.js')
  const { UserModel } = await import('../src/models/User.js')
  const { AdminAccessModel } = await import('../src/models/AdminAccess.js')
  const { startRegistration, handleRegistrationText } = await import('../src/flows/registration/index.js')
  const { issueCode } = await import('../src/services/browserLogin.service.js')
  const info = { id: 123456, is_bot: true, username: 'hub_test_bot', first_name: 'HUB' }
  const bot = new Bot<any>(token, { botInfo: info as any })
  let username: string | undefined = 'new_handle'
  const messages: any[] = []
  bot.api.config.use(async (_, method, payload) => {
    messages.push({ method, ...payload })
    if (method === 'getChat') return { ok: true, result: { id: payload.chat_id, type: 'private', username } } as any
    return {
      ok: true,
      result:
        method === 'getMe'
          ? info
          : { message_id: messages.length, chat: { type: 'private', id: 111 }, ...payload },
    } as any
  })
  registerHandlers(bot)
  const server = createApiServer({ botToken: token, port: 0 }, bot.api)
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + (server.address() as any).port + '/api'
  async function call(path: string, cookie = '', body?: unknown) {
    const res = await fetch(url + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'HubBrowser', origin, cookie, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    const cookies = res.headers.getSetCookie()
    return {
      status: res.status,
      data: ((await res.json()) as any).data,
      cookies,
      cookie: cookies.at(-1)?.split(';')[0] || '',
    }
  }
  let update = 1
  async function start(id: number, payload: string, callback = false) {
    const from = { id, first_name: 'Демо', is_bot: false }
    const msg = {
      message_id: update,
      from,
      chat: { id, type: 'private' },
      date: Math.floor(Date.now() / 1000),
    }
    await bot.handleUpdate({
      update_id: update++,
      ...(callback
        ? {
            callback_query: {
              id: String(update),
              from,
              data: payload,
              chat_instance: 'test',
              message: { ...msg, from: info },
            },
          }
        : {
            message: {
              ...msg,
              text: '/start ' + payload,
              entities: [{ type: 'bot_command', offset: 0, length: 6 }],
            },
          }),
    } as any)
  }
  const login = async () => {
    const entry = await call('/auth/start', '', {})
    assert.equal(entry.status, 200)
    assert.match(entry.cookies[0], /^__Host-hub_login=.*HttpOnly.*Secure/)
    return { cookie: entry.cookie, payload: new URL(entry.data.url).searchParams.get('start')! }
  }
  const lastCode = () =>
    messages
      .filter((m) => m.protect_content)
      .at(-1)
      ?.text.match(/<code>(\d+)<\/code>/)?.[1]
  const id = 111
  const first = await login()
  await start(id, first.payload)
  assert.equal(lastCode(), undefined)
  assert.equal(await UserModel.countDocuments({ telegramId: id }), 1)
  assert.equal(await issueCode(first.payload.slice(4), id, token), null)
  const ctx = { api: bot.api, from: { id, username: 'demo_user' } }
  await startRegistration(ctx, id)
  for (const answer of ['Тестовый участник', 'Тверь', 'Новая жизнь'])
    await handleRegistrationText(ctx, id, answer)
  await start(id, 'confirm_registration', true)
  const { packCb } = await import('../src/core/callback.js')
  const welcome = messages.findIndex(m => m.text?.includes('веб-версии ХАБа'))
  const codeMessage = messages.findIndex(m => m.protect_content)
  assert.ok(welcome >= 0 && codeMessage === welcome + 1)
  assert.ok(messages.slice(codeMessage + 1).some(m => m.method === 'sendPhoto'))
  const beforeDeniedAction = messages.length
  await start(id, packCb({ a: 'cart_accept', p: '507f1f77bcf86cd799439011' }), true)
  assert.ok(messages.slice(beforeDeniedAction).some(m =>
    m.method === 'answerCallbackQuery' && m.text === 'Недостаточно прав'))
  const code = lastCode()
  assert.ok(code)
  assert.equal((await call('/auth/verify', '', { code })).status, 410)
  const race = await Promise.all([1, 2].map(() => call('/auth/verify', first.cookie, { code })))
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 410])
  const session = race.find((r) => r.status === 200)!.cookie
  const me = await call('/me?visit=1', session)
  const visited = await UserModel.findOne({ telegramId: id })
  assert.ok(visited?.lastBotActivityAt && visited.lastWebVisitAt)
  await call('/me', session)
  assert.deepEqual((await UserModel.findOne({ telegramId: id }))?.lastWebVisitAt, visited.lastWebVisitAt)
  const directory = '/admin/directory?kind=users'
  assert.equal((await call(directory + '&channel=web', session)).status, 403)
  assert.equal(me.data.telegramId, id)
  assert.equal(me.data.fio, 'Тестовый участник')
  const initialTeams = (await call('/teams', session)).data
  assert.equal(initialTeams.length, 1)
  assert.equal(initialTeams[0].name, 'Новая жизнь, Тверь')
  assert.equal(initialTeams[0].viewerRole, 'owner')
  assert.equal((await call('/admin/session', session)).status, 403)
  assert.equal((await call('/admin/library', session)).status, 403)
  assert.equal((await call('/admin/overview', session)).status, 403)
  assert.equal((await call('/admin/inbox', session)).status, 403)
  const extra = await call('/teams', session, { name: 'Команда' })
  assert.equal(extra.status, 200)
  const afterCreate = (await call('/teams', session)).data
  assert.equal(afterCreate.length, 2)
  assert.equal(afterCreate.find((t: any) => t.id === initialTeams[0].id)?.name, 'Новая жизнь, Тверь')
  assert.equal(afterCreate.find((t: any) => t.id === extra.data.id)?.viewerRole, 'owner')
  const target = 987654
  await UserModel.create({ telegramId: target, username: 'former_handle', reg: 'done' })
  const contactPath = '/telegram/' + target
  assert.equal((await call(contactPath, session)).status, 403)
  await start(id, 'dm_' + target)
  assert.equal(messages.at(-1).text, 'Контакт недоступен.')
  await AdminAccessModel.create({ telegramId: id, role: 'adminPlus' })
  const web = (await call(directory + '&channel=web&group=with&q=тест&order=az', session)).data
  assert.equal(web.total, 1)
  assert.equal(web.items[0].lastWebVisitAt, visited.lastWebVisitAt.toISOString())
  const botOnly = (await call(directory + '&channel=bot&order=oldest', session)).data
  assert.equal(botOnly.total, 1)
  assert.equal(botOnly.items[0].telegramId, target)
  assert.equal(botOnly.items[0].hasWebVisit, false)
  assert.equal((await call(contactPath, session)).data.url, 'https://t.me/new_handle')
  assert.equal((await UserModel.findOne({ telegramId: target }))?.username, username)
  username = undefined
  const fallback = (await call(contactPath, session)).data
  assert.equal(fallback.url, 'https://t.me/hub_test_bot?start=dm_' + target)
  assert.equal((await UserModel.findOne({ telegramId: target }))?.username, undefined)
  await start(id, 'dm_' + target)
  assert.equal(messages.at(-1).reply_markup.inline_keyboard[0][0].url, 'tg://user?id=' + target)
  await UserModel.deleteOne({ telegramId: target })
  const personal = (await call('/inbox', session)).data
  assert.ok(personal.items.every((i: any) => !i.admin))
  await call('/inbox/read', session, { at: personal.at })
  const adminFeed = (await call('/admin/inbox', session)).data
  assert.ok(adminFeed.items.length && adminFeed.items.every((i: any) => i.admin && i.unread))
  await call('/admin/inbox/read', session, { at: adminFeed.at })
  assert.ok((await call('/admin/inbox', session)).data.items.every((i: any) => !i.unread))
  assert.equal((await call('/admin/overview', session)).status, 403)
  const flow = (body: object) => call('/workflow', session, body)
  const profile = (await flow({ entry: 'userCard', teamId: String(id) })).data
  assert.equal(profile.card.person.id, id)
  const city = profile.buttons.find((b: any) => b.kind === 'edit:city')
  const edit = { token: profile.token, action: city.index, value: 'Сочи' }
  await AdminAccessModel.updateOne({ telegramId: id }, { role: 'admin' })
  assert.equal((await flow(edit)).status, 403)
  await AdminAccessModel.updateOne({ telegramId: id }, { role: 'adminPlus' })
  // A second tab and an unrelated workflow must not invalidate an open profile.
  const secondProfile = (await flow({ entry: 'userCard', teamId: String(id) })).data
  assert.notEqual(secondProfile.token, profile.token)
  assert.equal((await flow({ entry: 'users' })).status, 200)
  assert.equal((await flow(edit)).data.card.city, 'Сочи')
  assert.equal((await flow(edit)).status, 409)
  const { TeamModel } = await import('../src/models/Team.js')
  const team = await TeamModel.findById(extra.data.id).orFail()
  const card = (await flow({ entry: 'teamCard', teamId: team.id })).data
  assert.equal(card.card.owner.id, id)
  assert.equal(card.card.products.length, 6)
  const rename = card.buttons.find((b: any) => b.kind === 'edit:name')
  const renamed = await flow({ token: card.token, action: rename.index, value: 'Команда теста' })
  assert.equal(renamed.data.card.name, 'Команда теста')
  assert.equal(card.card.id, team.id)
  const assigned = (await flow({ entry: 'userCard', teamId: String(id) })).data.card.teams
  assert.deepEqual(assigned.map((t: { id: string }) => t.id).sort(), [initialTeams[0].id, team.id].sort())
  const settings = { entry: 'teamCard', teamId: team.id, product: 'propresenter' }
  assert.equal((await flow(settings)).data.fields.product, 'propresenter')
  assert.equal((await flow({ ...settings, product: 'delete' })).status, 422)
  assert.equal((await call('/admin/directory?kind=teams&q=теста&group=empty', session)).data.total, 1)
  assert.equal((await call('/admin/directory?kind=teams&group=active', session)).data.total, 0)
  await AdminAccessModel.updateOne({ telegramId: id }, { role: 'admin' })
  assert.equal((await flow(settings)).status, 403)
  await TeamModel.deleteOne({ _id: team._id })
  const reviews = '/admin/review?kind=stream&status=accepted&page=0'
  assert.equal((await call(reviews, session)).status, 403)
  await AdminAccessModel.updateOne({ telegramId: id }, { role: 'superadmin' })
  const { ProPresenterVerificationModel } = await import('../src/models/ProPresenterVerification.js')
  const history = { teamId: initialTeams[0].id, flowNumber: 12, status: 'accepted', decidedBy: id }
  await ProPresenterVerificationModel.create({ ...history, adminMessageId: 20 })
  await ProPresenterVerificationModel.create({ ...history, adminMessageId: 21, requestedBy: target })
  const [recent, legacy] = (await call(reviews, session)).data.items
  assert.equal(recent.applicant.telegramId, target)
  assert.equal(recent.owner.telegramId, id)
  assert.equal(recent.reviewer.fio, 'Тестовый участник')
  assert.equal(legacy.applicant, undefined)
  assert.equal(legacy.teamId, initialTeams[0].id)
  assert.equal((await call('/admin/overview', session)).data.users, 1)
  const products = (await flow({ entry: 'subscriptions' })).data
  const product = (await flow({ token: products.token, action: 0 })).data
  const price = product.fields.rows[0]
  assert.equal(price.label, 'Цена, ₽')
  assert.ok(price.index >= 0)
  // The web editor's checkmark saves immediately. Verify the persisted price and a fresh read.
  const saved = await flow({ token: product.token, action: price.index, value: '730' })
  assert.equal(saved.status, 200)
  assert.equal(saved.data.fields.rows[0].draft, '730')
  const { ProductPriceModel } = await import('../src/models/ProductPrice.js')
  assert.equal((await ProductPriceModel.findOne({ productId: product.fields.product }))?.priceRub, 730)
  assert.equal((await call('/products', session)).data.find((p: any) => p.id === product.fields.product).priceRub, 730)
  await AdminAccessModel.updateOne({ telegramId: id }, { active: false })
  assert.equal((await call('/admin/overview', session)).status, 403)
  await call('/me', session, { fio: 'Тестовый участник', city: 'Москва', church: 'Новая жизнь' })
  assert.equal((await UserModel.findOne({ telegramId: id }))?.city, 'Москва')
  await UserModel.updateOne({ telegramId: id }, { city: 'Калуга' })
  assert.equal((await call('/me', session)).data.city, 'Калуга')
  assert.equal((await call('/auth/logout', session, {})).status, 200)
  assert.equal((await call('/me', session)).status, 401)
  const second = await login()
  await start(id, second.payload)
  assert.equal(messages.filter((m) => m.protect_content).length, 2)
  assert.equal(await TeamModel.countDocuments({ ownerId: id }), 1)
  const incorrect = lastCode() === '111111' ? '222222' : '111111'
  for (let i = 0; i < 5; i++)
    assert.equal((await call('/auth/verify', second.cookie, { code: incorrect })).status, i === 4 ? 410 : 422)
  assert.equal((await call('/auth/verify', second.cookie, { code: lastCode() })).status, 410)
  const third = await login()
  await start(id, third.payload)
  await call('/auth/cancel', third.cookie, {})
  assert.equal((await call('/auth/verify', third.cookie, { code: lastCode() })).status, 410)
  const fourth = await login()
  await start(id, fourth.payload)
  await mongoose.model('HubLoginChallenge').updateMany({}, { expiresAt: new Date(1) })
  assert.equal((await call('/auth/verify', fourth.cookie, { code: lastCode() })).status, 410)
  process.env.HUB_WEB_ADMINS_ONLY = 'true'
  const denied = await login()
  await start(id, denied.payload)
  const blocked = await call('/auth/verify', denied.cookie, { code: lastCode() })
  assert.equal(blocked.status, 403)
  assert.ok(!blocked.cookies.some((cookie) => cookie.includes('hub_session=')))
  await AdminAccessModel.updateOne({ telegramId: id }, { active: true, role: 'consultant' })
  const staff = await login()
  await start(id, staff.payload)
  const authenticated = await call('/auth/verify', staff.cookie, { code: lastCode() })
  assert.equal(authenticated.status, 200)
  assert.equal((await call('/me', authenticated.cookie)).status, 200)
  assert.equal((await call('/admin/payments', authenticated.cookie)).status, 403)
  await AdminAccessModel.updateOne({ telegramId: id }, { active: false })
  for (const route of ['/me', '/teams', '/admin/overview', '/admin/session'])
    assert.equal((await call(route, authenticated.cookie)).status, 403)
  process.env.HUB_WEB_ADMINS_ONLY = 'false'
  await start(id, 'hub')
  assert.equal(messages.at(-1).reply_markup.inline_keyboard[0][0].web_app.url, origin)

  // Preview only. The shared button should open the Mini App without a personal login ticket.
  const admin = 10001
  await start(admin, 'admin:broadcast:all', true)
  await bot.handleUpdate({
    update_id: update++,
    message: {
      message_id: update,
      date: Math.floor(Date.now() / 1000),
      from: { id: admin, first_name: 'Тест', is_bot: false },
      chat: { id: admin, type: 'private', first_name: 'Тест' },
      text: 'Открываем кабинет HUB',
    },
  })
  await start(admin, 'admin:broadcast:hub', true)
  await start(admin, 'admin:broadcast:preview', true)
  const previews = messages.filter((m) => m.method === 'copyMessage')
  assert.equal(previews.length, 1)
  assert.equal(previews[0].chat_id, admin)
  assert.equal(previews[0].reply_markup.inline_keyboard[0][0].web_app.url, origin)
  assert.equal(await UserModel.countDocuments({ telegramId: id }), 1)
})
