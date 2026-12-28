import { randomUUID } from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { Api } from 'grammy'

test('paid membership, targeted invitations, team access and support badges across roles', async t => {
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
  const db = 'hub_roles_' + randomUUID().replaceAll('-', '')
  await mongoose.connect('mongodb://127.0.0.1:' + port + '/' + db, { serverSelectionTimeoutMS: 3000 })
  t.after(async () => {
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase()
    await mongoose.disconnect()
  })
  const { UserModel } = await import('../src/models/User.js')
  const { TeamModel } = await import('../src/models/Team.js')
  const { PaymentModel } = await import('../src/models/Payment.js')
  const { TeamInviteModel } = await import('../src/models/TeamInvite.js')
  const { SupportTicketModel } = await import('../src/models/SupportTicket.js')
  const { SupportMessageModel } = await import('../src/models/SupportMessage.js')
  const { validateInvite, consumeInvite } = await import('../src/services/teamInvite.service.js')
  const { teamMembersScreen } = await import('../src/screens/team.js')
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
  await TeamInviteModel.init()
  await UserModel.create([admin, owner, member, other].map(telegramId => ({
    telegramId, reg: 'done', fio: 'Участник ' + telegramId, username: 'person' + telegramId, city: 'Private',
  })))
  const team = await TeamModel.create({ name: 'Тестовая команда', ownerId: owner,
    members: [{ telegramId: owner, role: 'owner' }] })
  assert.equal(team.subscriptions.size, 0)
  const staff = await import('../src/services/adminAccess.service.js')
  const grant = { telegramId: owner, actorId: admin, role: 'mentor' as const, permissions: ['support.reply'] }
  await staff.upsertAdminAccess(grant)
  const original = await staff.getAdminAccess(owner)
  assert.ok(original?.permissions.includes('support.reply'))
  await staff.disableAdminAccess(owner, admin)
  assert.equal(await staff.getAdminAccess(owner), null)
  assert.equal((await staff.listAdminAccess()).find(row => row.telegramId === owner)?.active, false)
  await assert.rejects(staff.restoreAdminAccess(owner, member))
  await staff.restoreAdminAccess(owner, admin)
  assert.deepEqual(await staff.getAdminAccess(owner), original)
  await assert.rejects(staff.disableAdminAccess(admin, admin, true))
  await assert.rejects(staff.disableAdminAccess(owner, member, true))
  await staff.disableAdminAccess(owner, admin, true)
  assert.equal(await staff.getAdminAccess(owner), null)
  assert.ok(!(await staff.listAdminAccess()).some(row => row.telegramId === owner))
  await assert.rejects(staff.restoreAdminAccess(owner, admin))
  await assert.rejects(staff.upsertAdminAccess({ ...grant, changeOnly: true }))
  assert.ok(await UserModel.exists({ telegramId: owner }))
  assert.ok(await TeamModel.exists({ _id: team.id, ownerId: owner }))
  await staff.upsertAdminAccess(grant)
  await staff.disableAdminAccess(owner, admin)
  await staff.disableAdminAccess(owner, admin, true)
  assert.ok(!(await staff.listAdminAccess()).some(row => row.telegramId === owner))

  const ticket = await SupportTicketModel.create({ userId: member, threadId: 55, metadata: { category: 'team' } })
  await SupportMessageModel.create(['user','user','admin'].map((senderType,i) => ({
    senderType, ticketId: ticket.id, senderId: senderType === 'user' ? member : admin, text: 'Тест ' + i, source: 'telegram',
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
  for (const feature of ['library', 'learning', 'forum']) {
    const poll = 'feature-votes/' + feature
    assert.deepEqual(await call(member, poll), { yes: 0, no: 0, vote: null })
    await call(member, 'me/vote', { feature, vote: true, telegramId: owner })
    await call(member, 'me/vote', { feature, vote: true })
    assert.deepEqual(await call(owner, poll), { yes: 1, no: 0, vote: null })
    await call(owner, 'me/vote', { feature, vote: true })
    await call(member, 'me/vote', { feature, vote: false })
    assert.deepEqual(await call(member, poll), { yes: 1, no: 1, vote: false })
    assert.deepEqual(await call(owner, poll), { yes: 1, no: 1, vote: true })
  }
  const invites = 'teams/' + team.id + '/invites'
  const pay = async () => PaymentModel.create({ teamId: team.id, userId: owner, productId: 'add_member',
    amount: 100, currency: 'rub', paymentMethod: 'demo', operation: 'purchase',
    receipt: { type: 'photo', telegramFileId: 'test' } })
  const step = (body: object) => call(owner, 'workflow', body)
  const search = (query: string) => call(owner, invites, { action: 'search', query })
  assert.equal((await search('участн')).items.length, 3)
  assert.equal((await search('@Person303')).items[0].telegramId, member)
  assert.deepEqual(Object.keys((await search('30303')).items[0]).sort(), ['fio','telegramId','username'])
  assert.deepEqual((await search('20202')).items, [])
  assert.deepEqual((await search('.*')).items, [])
  let order = await step({ entry: 'add_volunteer', teamId: team.id })
  for (const kind of ['pay_product','rub_methods','sbp','tbank','paid']) {
    const button = order.buttons.find((b: { kind: string }) => b.kind === kind)
    assert.ok(button, kind)
    const next = { token: order.token, action: button.index }
    if (kind === 'tbank') {
      assert.equal(button.pickRecipient, true)
      await call(owner, 'workflow', next, 422)
      await call(owner, 'workflow', { ...next, recipient: owner }, 422)
      await call(owner, 'workflow', { ...next, recipient: 99999 }, 422)
      order = await step({ ...next, recipient: member })
      assert.equal(order.order.recipient.telegramId, member)
    } else order = await step(next)
  }
  assert.equal(order.mode, 'receipt')
  const back = order.buttons.find((b: { kind: string }) => b.kind === 'back')
  order = await step({ token: order.token, action: back.index })
  assert.equal(order.order.recipient.telegramId, member)
  const paid = order.buttons.find((b: { kind: string }) => b.kind === 'paid')
  order = await step({ token: order.token, action: paid.index })
  assert.equal(order.mode, 'receipt')
  await call(other, 'workflow', { token: order.token, action: 0 }, 409)
  const submitted = await step({ token: order.token, file: { name: 'check.pdf', data: Buffer.from('%PDF-test').toString('base64') } })
  assert.equal(submitted.order?.screen, 'submitted')
  const payment = await PaymentModel.findOne({ teamId: team.id, status: 'pending', productId: 'add_member' })
  assert.ok(payment)
  assert.equal(payment.inviteRecipient, member)
  assert.equal(payment.telegramAdminThreadId, 91)
  assert.equal((await call(owner, invites, {})).length, 0)
  const decision = 'admin/payments/' + payment.id
  assert.equal((await call(admin, 'admin/inbox')).pendingPayments, 1)
  await call(owner, decision + '/accept', {}, 403)
  await call(admin, decision + '/accept', {})
  await call(admin, decision + '/accept', {}, 409)
  assert.equal((await call(admin, 'admin/inbox')).pendingPayments, 0)
  const [{ code }] = await call(owner, invites, {})
  assert.ok(JSON.stringify(calls.filter(c => c.method === 'sendMessage')).includes('join_' + code))
  assert.equal((await call(owner, invites, {})).length, 1)
  await call(0, 'teams', undefined, 401)
  await call(other, invites, {}, 404)
  await call(other, 'teams/' + team.id, undefined, 404)
  await call(other, 'workflow', { entry: 'team_propresenter', teamId: team.id }, 404)
  await call(other, 'support/conversations/' + ticket.id, undefined, 404)
  assert.equal((await call(other, 'payments')).length, 0)
  const personalFeed = await call(member, 'inbox')
  assert.equal(personalFeed.openSupport, 1)
  assert.equal(personalFeed.newSupport, 1)
  await call(member, 'inbox/read', { at: personalFeed.at, section: 'support' })
  assert.equal((await call(member, 'inbox')).newSupport, 0)
  const adminFeed = await call(admin, 'admin/inbox')
  assert.equal(adminFeed.newSupport, 1)
  const incoming = adminFeed.items.find((i: any) => i.href === '/admin/support/' + ticket.id)
  assert.equal(incoming.senderId, member)
  assert.equal(incoming.senderName, 'Участник 30303')
  assert.match(incoming.text, /^Тест /)
  assert.equal((await call(other, 'inbox')).items.length, 0)
  await call(admin, 'admin/inbox/read', { at: adminFeed.at, section: 'support' })
  assert.equal((await call(admin, 'admin/inbox')).newSupport, 0)
  assert.equal((await call(member, 'support/conversations'))[0].unread, 1)
  assert.equal((await call(admin, 'admin/support'))[0].unread, 2)
  await SupportMessageModel.create({ ticketId: ticket.id, senderType: 'admin', senderId: admin, source: 'web', text: 'Новый ответ' })
  assert.equal((await call(member, 'inbox')).newSupport, 1)
  assert.equal((await call(admin, 'admin/inbox')).newSupport, 0)
  const before = (await call(member, 'inbox')).items
  const answer = before.find((item: any) => item.href?.includes('/support/'))
  await call(member, 'inbox/read', { dismiss: answer.id })
  const after = (await call(member, 'inbox')).items
  assert.equal(after.length, before.length - 1)
  assert.ok(!after.some((item: any) => item.id === answer.id))
  assert.ok(after.some((item: any) => item.unread && item.href?.includes('/support/')))
  const send = { action: 'send', code, target: member }
  await call(owner, invites, send, 409)
  assert.equal((await validateInvite(code, other)).ok, false)
  assert.equal(await consumeInvite(code, other), null)
  await call(other, 'invite', { code, accept: true }, 422)
  const inbox = await call(member, 'inbox')
  await call(member, 'inbox/read', { at: inbox.at })
  assert.ok((await call(member, 'inbox')).items.some((n: any) => n.inviteCode === code && n.unread))
  await call(member, 'invite', { code, decline: true, reason: ' ' }, 422)
  await call(member, 'invite', { code, decline: true, reason: 'Не моя команда' })
  const [free] = await call(owner, invites, {})
  assert.equal(free.reason, 'Не моя команда')
  assert.ok((await call(owner, 'inbox')).items.some((n: any) => n.text === free.reason))
  assert.ok(!(await call(other, 'inbox')).items.some((n: any) => n.text === free.reason))
  assert.notEqual(free.code, code)
  await call(member, 'invite', { code, accept: true }, 422)
  await call(owner, invites, { ...send, code: free.code })
  await call(owner, invites, { action: 'cancel', code: free.code })
  const [again] = await call(owner, invites, {})
  await call(owner, invites, { ...send, code: again.code })
  await call(member, 'invite', { code: again.code, accept: true })
  await call(member, 'invite', { code: again.code, accept: true }, 422)
  assert.equal((await call(owner, invites, {})).length, 0)
  assert.equal((await call(member, 'teams'))[0].viewerRole, 'member')
  for (const uid of [member, owner]) {
    const events = (await call(uid, 'inbox')).items.filter(n => n.href === '/teams/' + team.id)
    assert.equal(events.length, 1)
  }
  assert.ok(!(await call(other, 'inbox')).items.some(n => n.href === '/teams/' + team.id))
  await TeamModel.updateOne({ _id: team._id }, { $set: { subscriptions: { propresenter: { status: 'active', expiresAt: new Date(Date.now() + 86400000 * 45),
      meta: { email: 'demo@example.com', password: 'demo-only', flowNumber: 7, chatLink: 'https://t.me/demo' } } } } })
  assert.ok(!JSON.stringify(await call(member, 'teams')).includes('demo-only'))
  assert.match((await teamMembersScreen(owner, team.id)).caption || '', /30303/)
  for (const entry of ['pay','checkout','renew','add_volunteer','propresenter'])
    await call(member, 'workflow', { entry, product: 'cmg', teamId: team.id }, 403)
  for (const action of ['invites','cart','owner'])
    await call(member, 'teams/' + team.id + '/' + action, {}, 403)
  for (const path of ['admin/overview','admin/support','admin/payments','admin/directory?kind=users'])
    await call(member, path, undefined, 403)
  const { handleCheckoutCart, handleRemoveFromCart } = await import('../src/handlers/cart.handlers.js')
  const { CartModel } = await import('../src/models/Cart.js')
  await call(owner, 'teams/' + team.id + '/cart', { product: 'cmg' })
  const cart = await CartModel.findOne({ teamId: team.id })
  assert.ok(cart?.items.length)
  const itemId = String(cart.items[0]._id)
  const denied: string[] = []
  const actor = { session: {}, answerCallbackQuery: async ({ text }: { text: string }) => denied.push(text) }
  await handleCheckoutCart(actor as any, member, team.id)
  await handleRemoveFromCart(actor as any, member, itemId)
  assert.equal(denied.length, 2)
  assert.equal((await call(owner, 'teams'))[0].cart.length, 1)
  assert.equal((await call(member, 'teams'))[0].cart.length, 0)
  await call(owner, 'teams/' + team.id + '/cart', { remove: itemId })
  assert.equal((await call(owner, 'teams'))[0].cart.length, 0)
  const pending = await pay()
  const reject = 'admin/payments/' + pending.id + '/reject'
  await call(admin, reject, {}, 422)
  await call(admin, reject, { reason: 'Ошибка чека' })
  const rejected = (await call(owner, 'inbox')).items.find((n: { paymentId?: string }) => n.paymentId === pending.id)
  assert.equal(rejected.rejectionReason, 'Ошибка чека')
  assert.equal(rejected.teamId, team.id)
  assert.equal(rejected.product, 'add_member')
  for (const kind of ['update', 'broadcast']) {
    await call(admin, 'admin/announcements', { kind, title: kind, text: 'Тест' }, 201)
    assert.ok((await call(owner, 'inbox')).items.some((n: { kind?: string }) => n.kind === kind))
  }
  const photo = { src: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', caption: 'Фон' }
  const content = {
    order: ['title', 'cover', 'message', 'buttons'], cover: photo,
    message: [{ tag: 'b', children: ['Привет'] }, { tag: 'photo', ...photo }, 'Ещё текст',
      { tag: 'a', href: 'https://example.org/', children: ['Ссылка'] }],
    buttons: [{ label: 'Подробнее', href: 'https://example.org/' }],
  }
  const guide = { version: 0, title: 'Вход', description: 'Вход в ХАБ', sections: [
    { title: 'Первый шаг', message: [...content.message, { tag: 'photo', src: '/guides/login.png', caption: 'Войти' }] },
  ] }
  assert.equal(await call(member, 'guides/start'), null)
  await call(member, 'admin/guides/start', guide, 403)
  await call(admin, 'admin/guides/start', { ...guide, sections: [{ title: 'Тест', message: [
    { tag: 'photo', src: 'https://example.org/1.png', caption: '' }, 'Текст',
  ] }] }, 422)
  await call(admin, 'admin/guides/start', guide)
  assert.deepEqual((await call(member, 'guides/start')).sections, guide.sections)
  assert.ok(!JSON.stringify(await call(member, 'guides')).includes('base64'))
  await call(admin, 'admin/guides/start', guide, 409)
  await call(admin, 'admin/guides/start', { ...guide, title: 'Вход с компьютера', version: 1 })
  assert.equal((await call(member, 'guides/start')).title, 'Вход с компьютера')
  const draft = { kind: 'broadcast', title: 'Проверка', content }
  await call(member, 'admin/announcements', draft, 403)
  for (const invalid of [{ buttons: [{ label: 'Тест', href: 'javascript:foo' }] },
    { message: [{ tag: 'script', children: ['x'] }] }, { cover: { ...photo, src: 'data:text/html;base64,QQ==' } }])
    await call(admin, 'admin/announcements', { ...draft, content: { ...content, ...invalid } }, 422)
  await call(admin, 'admin/announcements', draft, 201)
  const news = (await call(member, 'inbox')).items.find((n: { publicationId?: string }) => n.publicationId)
  assert.ok(news.publicationId)
  assert.ok(!JSON.stringify(news).includes('base64'))
  assert.deepEqual(await call(member, 'announcements/' + news.publicationId), content)
  await call(member, 'admin/audience', undefined, 403)
  await call(admin, 'admin/announcements', { ...draft, audience: {mode:'only',products:[]} }, 422)
  const { Yandex360MemberModel, Yandex360StreamModel } = await import('../src/models/Yandex360.js')
  const ya = await Yandex360StreamModel.create({ name: 'Тест' })
  await Yandex360MemberModel.create({ name: 'Тест', telegramId: other, streamId: ya._id })
  const extraTeam = await TeamModel.create({ name:'Контент', ownerId: owner, members: [
    { telegramId: other, status: 'active' }, { telegramId: admin, status: 'pending' },
  ], subscriptions: { cmg: { status:'active', expiresAt: new Date(Date.now()+86400000) } } })
  const { resolveAudience } = await import('../src/api/audience.js')
  assert.deepEqual(await resolveAudience({ mode:'all', products:['cmg','yandex_360'] }), [other])
  assert.deepEqual(await resolveAudience({ mode:'only', products:['cmg','yandex_360'] }), [])
  assert.deepEqual(await resolveAudience({ mode:'any', products:['cmg'] }), [owner,other])
  // The owner need not be duplicated in the members array.
  await call(admin, 'teams/' + extraTeam.id, undefined, 404)
  await call(owner, 'teams/' + extraTeam.id + '/rename', { name: 'Команда теста' })
  const { teamScreen } = await import('../src/screens/team.js')
  const expiry = new Date(Date.now() + 86400000)
  await TeamModel.updateOne({ _id: extraTeam.id }, { $set: {
    'subscriptions.propresenter': { status: 'active', expiresAt: expiry },
    'subscriptions.sunday_screens': { status: 'active', expiresAt: expiry },
  } })
  const processing = await PaymentModel.create({ teamId: extraTeam.id, userId: owner, productId: 'storyloops',
    amount: 725, currency: 'rub', paymentMethod: 'demo', operation: 'renewal', status: 'processing',
    receipt: { type: 'photo', telegramFileId: 'test' } })
  const webTeam = await call(owner, 'teams/' + extraTeam.id)
  assert.deepEqual(webTeam.subscriptions.map((s: { productId: string }) => s.productId),
    ['propresenter', 'sunday_screens', 'storyloops', 'cmg'])
  assert.equal(webTeam.subscriptions[2].status, 'pending')
  const botTeam = await teamScreen(other, extraTeam.id)
  assert.match(botTeam.caption, /Команда теста.*ProPresenter.*Sunday Screens.*Story Loop.*На проверке.*Church Motion Graphics/s)
  await TeamModel.updateOne({ _id: extraTeam.id }, { $set: {
    'subscriptions.storyloops': { status: 'active', expiresAt: expiry },
  } })
  const renewed = (await call(other, 'teams/' + extraTeam.id)).subscriptions[2]
  assert.equal(renewed.status, 'active')
  assert.equal(renewed.renewalPending, true)
  assert.match((await teamScreen(other, extraTeam.id)).caption, /Story Loop.*Продление: ⏳ На проверке/s)
  await processing.deleteOne()
  await extraTeam.deleteOne()
  await call(owner, 'teams/' + extraTeam.id, undefined, 404)
  await assert.rejects(teamScreen(other, extraTeam.id), /Team not found/)
  const { ProPresenterStreamModel } = await import('../src/models/ProPresenterStream.js')
  await ProPresenterStreamModel.create({ flowNumber:7, email:'stream@example.org', password:'test' })
  const streamDraft = { ...draft, title:'Только поток 7', telegram:true, requestId:randomUUID(),
    content:{ ...content, cover:undefined, message:['Привет'] },
    audience:{mode:'stream',service:'propresenter',stream:'7'} }
  await call(admin,'admin/announcements',streamDraft,201)
  await call(admin,'admin/announcements',streamDraft,201)
  const messages = () => calls.filter(c => c.method === 'sendMessage' && c.text.includes(streamDraft.title))
  for (let i=0; i<50 && messages().length<2; i++) await new Promise(resolve=>setTimeout(resolve,20))
  assert.deepEqual(messages().map(c=>c.chat_id).sort(),[owner,member])
  assert.deepEqual(await resolveAudience({ mode:'only', products:['propresenter'] }), [owner,member])
  const audience = { mode:'stream', service:'yandex_360', stream:ya.id }
  await call(admin, 'admin/announcements', { ...draft, audience, title:'Яндекс' }, 201)
  const targeted = (await call(other,'inbox')).items.find((n: {title:string})=>n.title==='Яндекс')
  assert.ok(targeted.publicationId)
  assert.ok(!(await call(owner,'inbox')).items.some((n: {title:string})=>n.title==='Яндекс'))
  await call(owner, 'announcements/'+targeted.publicationId, undefined, 404)
  await call(admin, 'admin/news/'+targeted.publicationId, { action:'delete' }, 404)
  await call(admin, 'admin/announcements', { ...draft, kind:'update' }, 201)
  const feed = await call(member, 'news')
  assert.equal(feed.items.length,2)
  const id = feed.items[0]._id
  await call(member,'admin/news/'+id,{action:'delete'},403)
  await call(admin,'admin/news/'+id,{action:'edit',title:'Изменено',content})
  assert.equal((await call(owner,'news?limit=1')).items[0].title,'Изменено')
  await call(admin,'admin/news/'+id,{action:'delete'})
  await call(owner,'announcements/'+id,undefined,404)
  assert.equal((await call(admin, 'admin/inbox')).pendingPayments, 0)
  assert.equal((await call(owner, invites, {})).length, 0)
  for (const entry of ['users','teams','subscriptions','streams','requests','admins','lessons','yandex','broadcast']) {
    await call(member, 'workflow', { entry }, 403)
    assert.ok((await call(admin, 'workflow', { entry })).token)
  }
  const { handleAcceptTeamInvite } = await import('../src/handlers/team.hadler.js')
  const { createTeamInvite } = await import('../src/services/teamInvite.service.js')
  const secondTeam = await TeamModel.create({ name: 'Отдельная команда', ownerId: other,
    members: [{ telegramId: other, role: 'owner' }] })
  const link = await createTeamInvite(secondTeam.id, other)
  const ctx = { api, answerCallbackQuery: async () => {}, replyWithPhoto: async () => ({ message_id: 3 }),
    reply: async () => ({ message_id: 4 }) }
  await handleAcceptTeamInvite(ctx as any, member, link.code)
  assert.equal((await call(member, 'teams')).length, 2)
  assert.equal((await call(owner, 'teams')).length, 1)
  await call(owner, 'teams/' + secondTeam.id, undefined, 404)
  await TeamModel.updateOne({ _id: team.id }, { $set: {
    'subscriptions.storyloops': { status: 'active', expiresAt: new Date(Date.now() + 86400000) },
    'subscriptions.cmg': { status: 'active', expiresAt: new Date(Date.now() + 86400000) },
  } })
  const request = { topic: 'Шаблоны PSD', links: ['https://storyloop.com/downloads/example'], note: '' }
  assert.equal((await call(admin, 'admin/library')).visible, false)
  assert.deepEqual(await call(other, 'library?page=0'), {hidden:true, packs:[]})
  await call(other, 'library/requests', request, 403)
  await call(other, 'library/000000000000000000000000/preview', undefined, 403)
  await call(other, 'admin/library/visibility', {enabled:true}, 403)
  assert.equal((await call(admin, 'library?page=0')).hidden, true)
  assert.equal((await call(other, 'me')).libraryVisible, false)
  await call(admin, 'admin/library/visibility', {enabled:true})
  assert.equal((await call(other, 'me')).libraryVisible, true)
  const batch = await call(other, 'library/requests', { topic: '', links: [
    'https://storyloop.com/a', 'https://storyloop.com/a?utm_source=chat', 'https://procontent.com/b',
  ], note: 'test' })
  assert.equal(batch.created, 2)
  assert.equal((await call(admin, 'admin/inbox')).newRequestAuthors, 1)
  assert.equal((await call(other, 'inbox')).newRequestAuthors, 0)
  assert.equal((await call(other, 'library/requests', { topic:'', links:['https://storyloop.com/a/'],note:'' })).pending, 1)
  assert.equal((await call(owner, 'library/requests?page=0')).items.length, 0)
  const requests = await call(admin, 'admin/library/requests?page=0&product=procontent&status=new')
  assert.equal(requests.items.length, 1)
  const queued = requests.items[0]
  assert.equal(queued.author, '@person40404')
  assert.equal((await call(admin, 'admin/library/requests?summary=1')).fresh, 2)
  await call(owner, 'library/requests/' + queued.id, { ...request, version: queued.version }, 409)
  await call(admin, 'admin/library/requests/' + queued.id, { ...queued, status: 'working', reply: 'В работе' })
  assert.equal((await call(other, 'library/requests?page=0&status=working')).items[0].reply, 'В работе')
  const { ContentPack } = await import('../src/models/ContentPack.js')
  const shared = { topic:'', links:['https://procontent.com/b/?utm_source=test'], note:'private note' }
  await call(owner, 'library/requests', shared)
  const sharedPath = 'admin/library/requests?page=0&product=procontent'
  const combined = await call(admin, sharedPath + '&q=person40404')
  assert.equal(combined.items[0].participants.length, 2)
  assert.equal((await call(admin, sharedPath)).items.length, 1)
  assert.equal((await call(admin, 'admin/library/requests?summary=1')).fresh, 1)
  const mine = (await call(owner, 'library/requests?page=0')).items[0]
  assert.equal(mine.status, 'working')
  assert.equal(mine.participants, undefined)
  assert.equal(mine.note, 'private note')
  const groupRow = combined.items[0]
  await call(admin, 'admin/library/requests/' + groupRow.id, { ...groupRow, status:'new', reply:'Уточняем' })
  assert.equal((await call(admin, 'admin/library/requests?summary=1')).fresh, 2)
  assert.equal((await call(admin, sharedPath + '&status=new')).items.length, 1)
  assert.equal((await call(admin, 'admin/inbox')).newRequestAuthors, 2)
  assert.equal((await call(owner, 'library/requests?page=0')).items[0].reply, 'Уточняем')
  const waitingPack = await ContentPack.create({title:'Shared', product:'procontent', published:false,
    categories:['Loops'], links:[{label:'Источник',url:'https://procontent.com/b?utm_source=admin'},
      {label:'Скачать',url:'https://storyloop.com/a'}]})
  await call(admin, 'admin/library/' + waitingPack.id + '/publish', {value:true})
  await call(admin, 'admin/library/' + waitingPack.id + '/publish', {value:true})
  const matches = await call(other, 'library/matches', { links: [...shared.links, 'https://storyloop.com/a'] })
  assert.equal(matches.length, 1)
  assert.deepEqual(matches[0].links, ['https://procontent.com/b/'])
  assert.equal(matches[0].id, waitingPack.id)
  assert.equal((await call(other, 'library/requests', shared)).available, 1)
  await call(other, 'admin/library/matches', { title:'Shared', links:[] }, 403)
  const checkTitle = { title:'Shared', links:[] }
  assert.equal((await call(admin, 'admin/library/matches', checkTitle))[0].sameTitle, true)
  assert.deepEqual(await call(admin, 'admin/library/matches', { ...checkTitle, exclude: waitingPack.id }), [])
  await call(admin, 'admin/library', { title:'Other', product:'procontent', topic:'', categories:['Loops'],
    links:[{ label:'Источник', url:shared.links[0] }], webOnly:true }, 409)
  for (const person of [owner, other]) {
    const ready = await call(person, 'library/requests?page=0&status=done')
    assert.equal(ready.items.length, 1)
    assert.equal(ready.items[0].participants, undefined)
    assert.equal(ready.items[0].packId, waitingPack.id)
    const notices = (await call(person, 'inbox')).items.filter(n => n.href === '/library?pack=' + waitingPack.id)
    assert.equal(notices.length, 1)
    assert.equal(notices[0].unread, true)
    const direct = (await call(person, 'library?pack=' + waitingPack.id)).packs
    assert.equal(direct.length, 1)
    assert.equal(direct[0].id, waitingPack.id)
    assert.equal(direct[0].links.length, 1)
  }
  assert.equal((await call(admin, sharedPath)).items.length, 1)
  assert.equal((await call(admin, 'admin/library/requests?summary=1')).fresh, 1)
  assert.equal((await call(admin, 'admin/inbox')).newRequestAuthors, 1)
  await call(admin, 'admin/library/' + waitingPack.id + '/publish', {value:false})
  assert.equal((await call(other, 'library?pack=' + waitingPack.id)).packs.length, 0)
  assert.deepEqual(await call(other, 'library/matches', shared), [])
  assert.ok(!(await call(member, 'inbox')).items.some(n => n.href === '/library?pack=' + waitingPack.id))
  const [olderPack, newer] = await ContentPack.create(['Золотой · дождь', 'Зимняя ночь'].map((title,i) => ({
    title, product: 'procontent', categories: ['Loops'], published: true, createdAt: new Date(1600000000000 + i * 1000),
    links: [{label:'Источник', url:'https://procontent.com/pack'+i}, {label:'Скачать', url:'https://disk.yandex.ru/secret'+i}],
  })))
  assert.equal((await call(other, 'library?page=0&sort=new')).packs[0].id, newer.id)
  assert.equal((await call(other, 'library?page=0&q=' + encodeURIComponent('дождь   ЗОЛОТОЙ'))).packs[0].id, olderPack.id)
  assert.equal((await call(other, 'library?page=0&q=secret0')).packs.length, 0)
  const history = 'library?page=0&sort=recent'
  for (const pack of [olderPack, newer, olderPack]) await call(other, 'library/' + pack.id + '/view', {})
  assert.deepEqual((await call(other, history)).packs.map(p => p.id), [olderPack.id, newer.id])
  assert.equal((await call(other, history)).packs[0].links.length, 1)
  assert.deepEqual((await call(member, history)).packs, [])
  await call(admin, 'admin/library/' + newer.id + '/publish', {value:false})
  await call(other, 'library/' + newer.id + '/view', {}, 404)
  assert.deepEqual((await call(other, history)).packs.map(p => p.id), [olderPack.id])
  await call(admin, 'admin/library/' + newer.id + '/publish', {value:true})
  const existing = await call(other, 'library/requests', { ...request, links:['https://procontent.com/pack0'] })
  assert.equal(existing.available, 1)
  await call(other, 'library/' + olderPack.id + '/favorite', {value: true})
  const popular = (await call(other, 'library?page=0&sort=popular')).packs
  assert.equal(popular[0].id, olderPack.id)
  assert.equal(popular[0].locked, true)
  assert.equal(popular[0].links.length, 1)
  const accessTeam = await TeamModel.create({
    name: 'Библиотека', ownerId: owner,
    members: [{ telegramId: other, status: 'active' }, { telegramId: member, status: 'pending' }],
    subscriptions: { procontent: { status: 'active', expiresAt: expiry } },
  })
  const directPack = 'library?pack=' + olderPack.id
  const packPath = directPack + '&teamId=' + accessTeam.id
  for (const suffix of ['', '&teamId=invalid', '&teamId=' + secondTeam.id, '&teamId=' + team.id]) {
    const lockedPack = (await call(owner, directPack + suffix)).packs[0]
    assert.equal(lockedPack.locked, true)
    assert.equal(lockedPack.links.length, 1)
  }
  const access = (await call(other, packPath)).packs[0]
  assert.equal(access.locked, false)
  assert.equal((await call(owner, packPath)).packs[0].locked, false)
  assert.equal((await call(member, packPath)).packs[0].locked, true)
  assert.equal(access.links[0].url, 'https://procontent.com/pack0')
  const download = access.links[1].url
  assert.match(download, /^\/api\/library\/[^/]+\/download\?/)
  assert.equal((await call(other, download.slice(5))).url, 'https://disk.yandex.ru/secret0')
  await call(member, download.slice(5), undefined, 403)
  await call(other, download.slice(5).replace(accessTeam.id, secondTeam.id), undefined, 403)
  await call(other, download.slice(5).split('&teamId=')[0], undefined, 403)
  assert.equal((await call(other, history + '&teamId=' + accessTeam.id)).packs[0].locked, false)
  assert.equal((await call(other, history + '&teamId=' + secondTeam.id)).packs[0].locked, true)
  await TeamModel.updateOne({ _id: accessTeam.id }, { $set: {
    'subscriptions.procontent.expiresAt': new Date(Date.now() - 1),
  } })
  await call(other, download.slice(5), undefined, 403)
  assert.equal((await call(other, packPath)).packs[0].locked, true)
  assert.equal((await call(other, history)).packs[0].links.length, 1)
  // Each subscription must unlock only its own packs, even with other expired products.
  const services = ['procontent', 'cmg', 'storyloops', 'cgs', 'sunday_screens']
  const samples = await ContentPack.create(services.map(product => ({
    product, title: 'AccessMatrix ' + product, categories: ['Loops'], published: true,
    links: [{ label: 'Скачать', url: 'https://example.org/' + product }],
  })))
  for (const active of services) {
    await TeamModel.updateOne({ _id: accessTeam.id }, { $set: {
      subscriptions: Object.fromEntries(services.map(id => [id, {
        status: id === active ? 'active' : 'expired', expiresAt: expiry,
      }])),
    } })
    for (const person of [owner, other]) {
      const { packs } = await call(person, 'library?page=0&q=AccessMatrix&teamId=' + accessTeam.id)
      assert.equal(packs.length, services.length)
      for (const pack of packs) {
        // Story Loop and CMG in the owner's other team must not grant access here.
        const allowed = pack.product === active
        assert.equal(pack.locked, !allowed, [person, active, pack.product].join('/'))
        assert.equal(pack.links.length, allowed ? 1 : 0)
      }
      const link = packs.find(pack => pack.product === active).links[0]
      assert.equal((await call(person, link.url.slice(5))).url, 'https://example.org/' + active)
    }
  }
  await ContentPack.deleteMany({ _id: { $in: samples.map(pack => pack._id) } })
  await accessTeam.deleteOne()
  const many = Array.from({length: 21}, (_,i) => 'https://sundayscreens.com/test-' + i)
  const added = await call(other, 'library/requests', { ...request, links: many })
  assert.equal(added.created, 21)
  const listPath = 'admin/library/requests?product=sunday_screens&q=person40404&page='
  const firstPage = await call(admin, listPath + 0)
  const secondPage = await call(admin, listPath + 1)
  assert.equal(firstPage.items.length, 20)
  assert.equal(firstPage.more, true)
  assert.equal(secondPage.items.length, 1)
  assert.equal(secondPage.more, false)
  assert.equal(new Set([...firstPage.items,...secondPage.items].map(r => r.id)).size, 21)
  assert.equal((await call(owner, 'library/requests?product=sunday_screens&page=0')).items.length, 0)
  await call(owner, 'library/requests', request)
  const [submittedRequest] = await call(owner, 'library/requests?product=storyloops')
  assert.equal(submittedRequest.product, 'storyloops')
  const changedRequest = { ...submittedRequest, links:['https://storyloop.com/downloads/updated'], note:'Изменено' }
  await call(owner, 'library/requests/' + submittedRequest.id, changedRequest)
  const edited = (await call(admin, 'admin/library/requests?product=storyloops&page=0')).items.find(r => r.id === submittedRequest.id)
  assert.deepEqual(edited.links, changedRequest.links)
  assert.equal(edited.note, changedRequest.note)
  await call(admin, 'admin/library/requests/' + edited.id, { ...edited, status:'working', reply:'' })
  const locked = (await call(owner, 'library/requests?product=storyloops'))[0]
  await call(owner, 'library/requests/' + locked.id, locked, 409)
  await call(admin, 'admin/library/visibility', {enabled:false})
  assert.equal((await call(owner, 'me')).libraryVisible, false)
  assert.deepEqual(await call(owner, 'library?page=0'), {hidden:true, packs:[]})
  await call(admin, 'library/' + olderPack.id + '/poster', undefined, 403)
  assert.equal((await call(owner, 'library?pack=' + olderPack.id)).hidden, true)
  const buffered = await ContentPack.create({title:'Буфер', product:'storyloops', published:false, draft:true,
    mime:'video/mp4', diskPreview:'hub/' + randomUUID() + '.mp4', categories:['Loops'], links:[]})
  const { packPoster } = await import('../src/api/packPoster.js')
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64')
  const jpeg = await packPoster(buffered.diskPreview!, async () => png)
  assert.equal(jpeg.subarray(0,2).toString('hex'), 'ffd8')
  assert.deepEqual(Buffer.from(await packPoster(buffered.diskPreview!, async () => { throw Error('offline') })), jpeg)
  await call(owner, 'library/' + buffered.id + '/poster', undefined, 403)
  await call(owner, 'library/' + buffered.id + '/intro', undefined, 403)
  const { previewFiles } = await import('../src/api/previewFiles.js')
  const files = previewFiles()
  const { execFileSync } = await import('node:child_process')
  const { previewIntros } = await import('../src/api/previewIntro.js')
  const sample = execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=128x72:duration=4',
    '-c:v', 'libx264', '-threads', '1', '-movflags', 'frag_keyframe+empty_moov', '-f', 'mp4', 'pipe:1'])
  const video = await ContentPack.create({title:'Видео', product:'storyloops', published:false, draft:true,
    mime:'video/mp4', diskPreview:'hub/' + randomUUID() + '.mp4', categories:['Loops'], links:[]})
  await files.save(video.diskPreview!, sample)
  try {
    const url = 'http://127.0.0.1:' + addr.port + '/api/admin/library/' + video.id + '/intro'
    const result = await fetch(url, {headers:{authorization:'dev ' + admin}})
    assert.equal(result.status, 200)
    assert.equal(result.headers.get('content-type'), 'video/mp4')
    const intro = Buffer.from(await result.arrayBuffer())
    assert.equal(intro.toString('ascii', 4, 8), 'ftyp')
    assert.ok(intro.length <= 256 * 1024)
  } finally {
    await files.remove(video.diskPreview!)
    await previewIntros(files).remove(video.diskPreview!)
    await video.deleteOne()
  }
  const clip = Buffer.alloc(3 * 1024 * 1024 + 30, 7)
  const mediaUrl = 'http://127.0.0.1:' + addr.port + '/api/admin/library/' + buffered.id + '/preview?part='
  await files.save(buffered.diskPreview!, clip)
  try {
    const headers = {authorization:'dev ' + admin}
    const parts = await Promise.all([0,1].map(n => fetch(mediaUrl + n, { headers })))
    assert.deepEqual(parts.map(p => p.headers.get('x-hub-more')), ['1','0'])
    assert.deepEqual(Buffer.concat(await Promise.all(parts.map(async p => Buffer.from(await p.arrayBuffer())))), clip)
    assert.equal((await fetch(mediaUrl + 2, {headers})).status, 416)
  } finally { await files.remove(buffered.diskPreview!) }
  const payload = { title:'Буфер', product:'storyloops', topic:'', categories:['Loops'],
    links:[{label:'Источник',url:changedRequest.links[0]}], version:buffered.updatedAt, webOnly:true }
  await call(admin, 'admin/library/' + buffered.id + '/edit', payload)
  assert.equal((await ContentPack.findById(buffered.id))?.published, true)
  assert.ok(!(await call(owner, 'inbox')).items.some(n => n.href === '/library?pack=' + buffered.id))
  await SupportTicketModel.updateOne({ _id: ticket.id }, { status: 'closed' })
  assert.equal((await call(member, 'inbox')).openSupport, 0)
  assert.equal((await call(member, 'inbox')).newSupport, 0)
  assert.equal((await call(admin, 'admin/inbox')).openSupport, 0)
  assert.equal((await call(admin, 'admin/support'))[0].unread, 0)
  // The list endpoints must scope both the count and every page to the viewer.
  const orders = await PaymentModel.insertMany(Array.from({ length: 34 }, (_, i) => ({
    teamId: team.id, userId: other, productId: 'cmg', amount: i + 1, currency: 'rub',
    paymentMethod: 'demo', operation: 'purchase', status: 'accepted',
    receipt: { type: 'photo', telegramFileId: 'hidden' },
  })))
  const page = await call(other, 'payments?page=0')
  assert.equal(page.total, 34)
  assert.equal(page.items.length, 15)
  assert.equal((await call(other, 'payments?page=2')).items.length, 4)
  assert.equal((await call(member, 'payments?page=0&focus=' + orders[0].id)).total, 0)
  assert.equal((await call(admin, 'admin/payments?page=0&q=person40404&status=accepted')).total, 34)
  assert.equal((await call(other, 'payments?page=0&q=Church')).total, 34)
  assert.ok(!JSON.stringify(page).includes('hidden'))
  await call(other, 'admin/payments?page=0', undefined, 403)
  await call(other, 'admin/support?page=0', undefined, 403)
  await SupportTicketModel.insertMany(Array.from({ length: 17 }, (_, i) => ({
    userId: other, threadId: 700 + i, status: 'closed', metadata: { category: 'payment' },
  })))
  const chats = await call(admin, 'admin/support?page=1&category=payment&q=person40404')
  assert.equal(chats.total, 17)
  assert.equal(chats.items.length, 2)
  assert.equal((await call(member, 'support/conversations?page=0&category=payment')).total, 0)
  await SupportMessageModel.insertMany(Array.from({ length: 45 }, (_, i) => ({
    ticketId: ticket.id, senderType: 'user', source: 'telegram', text: String(i),
    createdAt: new Date(Date.now() - 60000 + i), updatedAt: new Date(Date.now() - 60000 + i),
  })))
  const chat = 'support/conversations/' + ticket.id + '?window=1'
  await call(other, chat, undefined, 404)
  const current = await call(member, chat)
  assert.equal(current.messages.length, 30)
  assert.ok(current.hasOlder)
  const older = await call(member, chat + '&before=' + current.messages[0].id)
  const all = [...older.messages, ...current.messages].map(m => m.id)
  assert.equal(new Set(all).size, await SupportMessageModel.countDocuments({ ticketId: ticket.id }))
  await SupportMessageModel.create({ ticketId: ticket.id, senderType: 'admin', source: 'telegram', text: 'delta' })
  const delta = await call(member, chat + '&since=' + current.cursor)
  assert.ok(delta.partial)
  assert.equal(delta.messages.at(-1).text, 'delta')
  assert.ok(delta.messages.length < 30)

  // Buy a seat without a recipient. Only approval releases a reusable code.
  order = await step({ entry: 'add_volunteer', teamId: team.id })
  for (const kind of ['pay_later', 'rub_methods', 'sbp', 'tbank', 'paid']) {
    const button = order.buttons.find((b: { kind: string }) => b.kind === kind)
    assert.ok(button, kind)
    assert.equal(button.pickRecipient, false)
    order = await step({ token: order.token, action: button.index })
    assert.equal(order.order.inviteLater, true)
    assert.equal(order.order.recipient, undefined)
  }
  const later = await step({ token: order.token, file: { name: 'seat.pdf', data: Buffer.from('%PDF-test').toString('base64') } })
  assert.equal(later.order.screen, 'submitted')
  const seatPayment = await PaymentModel.findOne({ teamId: team.id, status: 'pending', productId: 'add_member' })
  assert.ok(seatPayment)
  assert.ok(!seatPayment.inviteRecipient)
  assert.equal((await call(owner, invites, {})).length, 0)
  await call(admin, 'admin/payments/' + seatPayment.id + '/accept', {})
  const [seat] = await call(owner, invites, {})
  assert.equal(seat.recipient, null)
  await call(other, 'invite', { code: seat.code, accept: true })
  const remove = 'teams/' + team.id + '/remove-member'
  await call(member, remove, { target: other }, 403)
  await call(owner, remove, { target: owner }, 409)
  await call(owner, remove, { target: other })
  await call(owner, remove, { target: other }, 409)
  await call(other, 'invite', { code: seat.code, accept: true }, 422)
  const reopened = await call(owner, invites, {})
  assert.equal(reopened.length, 1)
  assert.notEqual(reopened[0].code, seat.code)
  assert.equal((await TeamInviteModel.findOne({ paymentId: seatPayment.id }))?.code, reopened[0].code)
  await call(owner, invites, { action: 'send', code: reopened[0].code, target: other })
  await call(other, 'invite', { code: reopened[0].code, accept: true })
  assert.equal((await call(owner, invites, {})).length, 0)
})
