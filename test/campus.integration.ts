import { randomUUID } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { Api } from 'grammy'

test('Campus · каталог, заявки и одновременное резервирование', async t => {
  const port = Number(process.env.HUB_TEST_MONGO_PORT)
  assert.ok(Number.isInteger(port) && port > 0 && port < 65536)
  const admin = 10101, owner = 20202, member = 30303, other = 40404
  const token = '123456:isolated-test'
  Object.assign(process.env, {
    ADMIN_IDS: String(admin), ADMIN_ID: String(admin), ADMIN_GROUP_ID: '-10', CONTENT_GROUP_ID: '-11',
    SUPPORT_GROUP_ID: '-12', SUNDAY_SCREENS_GROUP_ID: '-13', PROP_WAITLIST_THREAD_ID: '14',
    PROP_STREAM_VERIFY_THREAD_ID: '15', LOG_GROUP_ID: '0', BOT_TOKEN: token, DISABLE_BACKGROUND_JOBS: 'true',
    HUB_WEB_ADMINS_ONLY: 'false', PAYMENT_CARD: 'demo', PAYMENT_SBP: 'demo', PAYMENT_RECEIVER_NAME: 'demo',
  })
  const db = 'hub_campus_' + randomUUID().replaceAll('-', '')
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + db, { serverSelectionTimeoutMS: 3000 })
  t.after(async () => {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  const { UserModel } = await import('../src/models/User.js')
  const { TeamModel } = await import('../src/models/Team.js')
  const { createApiServer } = await import('../src/api/server.js')
  const calls: any[] = []
  // The web adapter creates a second grammY client using the same options.
  const api = new Api(token, { fetch: async url => {
    const method = String(url).split('/').pop()
    calls.push({ method })
    const result = method === 'createForumTopic' ? { message_thread_id: 91 } : { message_id: calls.length }
    return Response.json({ ok: true, result })
  } })
  api.config.use(async (_, method, payload) => {
    calls.push({ method, ...payload })
    return { ok: true, result: method === 'getMe' ? { username: 'test_bot', id: 123456, is_bot: true }
      : method === 'getUserProfilePhotos' ? { photos: [] } : { message_id: calls.length, document: { file_id: 'receipt-test', file_name: 'check.pdf', mime_type: 'application/pdf' } } } as any
  })
  await UserModel.create([admin, owner, member, other].map(telegramId => ({
    telegramId, reg: 'done', fio: 'Участник ' + telegramId, username: 'person' + telegramId, city: 'Private',
  })))
  const server = createApiServer({ botToken: token, port: 0, allowDevAuth: true }, api)
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const addr = server.address()
  assert.ok(addr && typeof addr !== 'string')
  const call = async (id: number, path: string, body?: object, expected = 200) => {
    const response = await fetch('http://127.0.0.1:' + addr.port + '/api/' + path, {
      method: body ? 'POST' : 'GET', headers: id ? { authorization: 'dev ' + id } : {}, body: JSON.stringify(body),
    })
    const json = await response.json()
    assert.equal(response.status, expected, path + ' ' + JSON.stringify(json.error))
    return json.data
  }
  const { ProPresenterStreamModel } = await import('../src/models/ProPresenterStream.js')
  const { ProPresenterDeviceRequestModel } = await import('../src/models/ProPresenterDevice.js')
  const expiresAt = new Date(Date.now()+90*86400000)
  const team = await TeamModel.create({ name: 'Команда тестовой площадки', ownerId: admin,
    members: [{ telegramId: admin, role: 'owner' }],
    subscriptions: { propresenter: { status: 'active', expiresAt, meta: { flowNumber: 12 } } } })
  await ProPresenterStreamModel.create({ flowNumber: 12, email: 'demo', password: 'demo', expiresAt })
  await ProPresenterDeviceRequestModel.create({teamId: team.id, requestedBy: owner, action: 'add',
    deviceName: 'Mac mini · Большой зал', toFlow: 12, status: 'approved', decidedBy: admin, decidedAt: new Date()})
  const review = await call(admin, 'admin/review?status=accepted&page=0')
  assert.equal(review.items[0].applicant.telegramId, owner)
  assert.equal(review.items[0].owner.telegramId, admin)
  assert.equal(review.items[0].reviewer.telegramId, admin)
  assert.ok(!JSON.stringify(review).includes('password'))
  const step = (body: object) => call(admin, 'workflow', body)
  let view = await step({ entry: 'subscriptions' })
  const click = async (label: RegExp, value?: string) => {
    const button = view.buttons.find((b: any) => label.test(b.text))
    assert.ok(button, JSON.stringify([view.text,view.buttons.map((b:any) => b.text)]))
    view = await step({token: view.token, action: button.index, value})
  }
  await click(/ProPresenter/)
  await click(/Изменить цену/, '181,50')
  assert.equal(view.fields.rows[0].draft, '181.5')
  assert.equal((await ProPresenterStreamModel.findOne({ flowNumber: 12 }))?.renewalUsd, 45)
  view = await step({ entry: 'streams' })
  await click(/^Цены$/)
  assert.deepEqual(view.fields.rows.map((row: any) => row.draft), ['181.5', '45'])
  view = await step({ entry: 'streams' })
  await click(/Поток #12/)
  assert.ok(!view.fields.rows.some((row: any) => row.label.startsWith('Подключение')))
  assert.equal(view.fields.rows.find((row: any) => row.label.startsWith('Продление')).draft, '45')
  await call(other, 'workflow', {entry:'subscriptions'},403)
  view = await step({entry: 'team_propresenter', teamId: team.id})
  await click(/Campus/)
  await click(/Приобрести Cloud/)
  view = await step({token:view.token, text:'1'})
  await click(/Оплатить/)
  assert.equal(view.order.usd, 22.5)
  const { readCampus, saveCampus, campusAccess } = await import('../src/services/campusStore.js')
  const { request, offer } = await import('../src/services/campus.js')
  await assert.rejects(campusAccess(12, team.id, other, false))
  await assert.rejects(campusAccess(12, team.id, other, true))
  const attempts = await Promise.all([readCampus(12), readCampus(12)])
  const results = await Promise.allSettled(attempts.map(c => {
    request(c, team.id, admin, [offer('cloud',1)], +expiresAt, Date.now())
    return saveCampus(c, admin, team.id,'cloud')
  }))
  assert.equal(results.filter(r => r.status === 'fulfilled').length,1)
  assert.equal((await readCampus(12)).orders.length,2)
  for (const kind of ['rub_methods','sbp','tbank','paid']) {
    const button = view.buttons.find((b: { kind: string }) => b.kind === kind)
    assert.ok(button, kind + JSON.stringify(view.buttons))
    view = await step({token: view.token, action: button.index})
  }
  assert.equal(view.mode, 'receipt')
  await step({ token: view.token, file: { name: 'check.pdf', data: Buffer.from('%PDF-test').toString('base64') } })
  const { PaymentModel } = await import('../src/models/Payment.js')
  const payment = await PaymentModel.findOne({teamId:team.id, status:'pending'})
  assert.equal(payment?.amount,2250)
  assert.equal((await readCampus(12)).orders[0].status,'checking')
  const path = 'admin/payments/' + payment!.id + '/accept'
  await call(other,path,{},403)
  await call(admin,path,{})
  await call(admin,path,{},409)
  const paid = await readCampus(12)
  assert.equal(paid.orders[0].status,'paid')
  assert.equal(paid.rights.length,0)
  view = await step({ entry: 'streams' })
  if (!view.proStreams) await click(/поток/i)
  await click(/#12/)
  await click(/Campus/)
  await click(/тестовой/)
  await click(/Подтвердить выдачу/)
  assert.equal((await readCampus(12)).rights.length,1)
  await click(/Личная цена/)
  view = await step({token:view.token, text:'0'})
  assert.equal((await ProPresenterStreamModel.findOne({ flowNumber: 12 }))?.personalCents?.get(team.id),0)
  await click(/Внести расход/)
  view = await step({token:view.token, text:'8,4'})
  assert.equal(view.campus.usage.gb,8.4)
  view = await step({ entry: 'subscriptions' })
  await click(/Хранилище · 15 ГБ/)
  await click(/Изменить цену/, '12,49')
  assert.equal(view.fields.rows[0].draft, '12.49')
  const { campusStep } = await import('../src/handlers/campus.handlers.js')
  const { campusPrices } = await import('../src/services/productPrice.service.js')
  // Simulate a bot process that hasn't read the latest web edit yet.
  campusPrices.storage15 = 1500
  let buttons: { text: string; callback_data: string }[] = []
  const botContext = {
    from: { id: admin }, chat: { type: 'private' }, session: {}, answerCallbackQuery: async () => {},
    reply: async (_text: string, options: any) => { buttons = options.reply_markup.inline_keyboard.flat() },
  } as any
  await campusStep(botContext, 'cp:team:12:' + team.id)
  await campusStep(botContext, buttons.find(b => b.text === 'Увеличить объём')!.callback_data)
  assert.ok(buttons.some(b => b.text === '+15 ГБ · 12,49 $'))
  assert.ok(buttons.some(b => b.text === '+10 ГБ · 10 $'))
  const capacity = await readCampus(12)
  capacity.capacity = 200
  await saveCampus(capacity, admin, '', 'capacity')
  view = await step({entry: 'team_propresenter', teamId: team.id})
  await click(/Campus/)
  await click(/Увеличить объём/)
  assert.equal(view.buttons.filter((b: any) => /ГБ ·/.test(b.text)).length, 6)
  await click(/15 ГБ · 12,49/)
  await click(/Оплатить.*15 ГБ/)
  assert.equal(view.order.usd, 12.49)
  assert.equal(+(await TeamModel.findById(team.id))!.subscriptions.get('propresenter')!.expiresAt!, +expiresAt)
})
