import assert from 'node:assert/strict'
import test from 'node:test'
import { TeamModel } from '../src/models/Team.js'
import { UserModel } from '../src/models/User.js'
import { PaymentModel } from '../src/models/Payment.js'
import { TeamInviteModel } from '../src/models/TeamInvite.js'
import { ProPresenterDeviceModel } from '../src/models/ProPresenterDevice.js'
import { ProPresenterRenewalCampaignModel } from '../src/models/ProPresenterRenewal.js'
import { ProPresenterStreamModel } from '../src/models/ProPresenterStream.js'
import { GroupAccessRevocationModel } from '../src/models/GroupAccessRevocation.js'
import { parseCb } from '../src/core/callback.js'
import { teamScreen, teamProPresenterScreen, teamContentScreen, teamMembersScreen, teamOwnerTransferScreen, teamOwnerConfirmScreen } from '../src/screens/team.js'
import { teamListScreen } from '../src/screens/team-list.js'
import { validateInvite } from '../src/services/teamInvite.service.js'
import { getProduct } from '../src/config/products.js'

const teamId = '507f1f77bcf86cd799439010'
function setup(t: any, members = 1) {
  const team = {
    name: 'ХАБ', ownerId: 10,
    members: Array.from({ length: members }, (_, index) => ({ telegramId: 10 + index, role: index ? 'member' : 'owner', status: 'active' })),
    subscriptions: new Map<string, any>([
      ['propresenter', { status: 'active', expiresAt: new Date(Date.now() + 30 * 86_400_000), meta: { flowNumber: 2, chatLink: 'https://t.me/stream' } }],
      ['procontent', { status: 'active', expiresAt: new Date(Date.now() + 20 * 86_400_000) }],
    ]),
  }
  t.mock.method(TeamModel as any, 'findById', async () => team)
  t.mock.method(UserModel as any, 'findOne', async () => ({ telegramId: 10, fio: 'Администратор' }))
  t.mock.method(UserModel as any, 'find', async () => team.members.map((member: any) => ({ telegramId: member.telegramId, fio: `Участник ${member.telegramId}`, username: `user${member.telegramId}` })))
  t.mock.method(PaymentModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [{ name: 'Mac', flowNumber: 2 }] }))
  t.mock.method(ProPresenterRenewalCampaignModel, 'find', () => ({ select: () => ({ lean: async () => [{ flowNumber: 10, priceUsd: 38 }] }) }))
  t.mock.method(ProPresenterStreamModel as any, 'find', async () => [{ flowNumber: 2, email: 'stream@example.com', password: 'secret-pass', chatId: -1009999999999, chatLink: 'https://t.me/stream', expiresAt: new Date(Date.now() + 30 * 86_400_000) }])
  return team
}
function secureContext(t: any, team: any) {
  t.mock.method(TeamModel as any, 'find', async () => [team])
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => ({ flowNumber: 2 }))
  t.mock.method(GroupAccessRevocationModel as any, 'findOne', async () => null)
  return { api: { async createChatInviteLink(chatId: number, options: any) {
    assert.equal(options.creates_join_request, true)
    return { invite_link: `https://t.me/+protected-${chatId}` }
  } } }
}
function buttons(screen: any) { return screen.keyboard.inline_keyboard.flat() }

test('team list shows the requested profile icons', async (t) => {
  t.mock.method(TeamModel as any, 'find', async () => [])
  t.mock.method(UserModel as any, 'findOne', async () => ({ fio: 'Виталий', city: 'Ханская', church: 'Спасение' }))
  const screen = await teamListScreen(10)
  assert.match(screen.caption, /Виталий\n🏙 Город: Ханская\n⛪ Церковь: Спасение/)
  assert.deepEqual(
    screen.caption_entities?.filter((entity: any) => entity.type === 'custom_emoji').slice(1, 4)
      .map((entity: any) => entity.custom_emoji_id),
    ['6032693626394382504', '5821128296217185461', '5370857213533379300']
  )
})

test('team overview is compact and routes to three detailed screens', async (t) => {
  setup(t)
  const screen = await teamScreen(10, teamId)
  assert.ok(screen.caption.length < 1024)
  const quotes = screen.caption_entities?.filter((entity: any) => entity.type === 'expandable_blockquote') || []
  assert.equal(quotes.length, 2)
  const contentQuote = screen.caption.slice(quotes[1].offset, quotes[1].offset + quotes[1].length)
  assert.match(contentQuote, /Контент для экранов\n\nПодписок 1\/5\n/)
  assert.ok(contentQuote.indexOf('Подписок 1/5') < contentQuote.indexOf('ProContent'))
  assert.deepEqual(buttons(screen).slice(0, 3).map((button: any) => parseCb(button.callback_data)?.s), ['team_propresenter', 'team_content', 'team_members'])
  assert.ok(!buttons(screen).some((button: any) => button.text?.startsWith('Чат')))
})

test('ProPresenter and content details keep chats and purchases in their own screens', async (t) => {
  const team = setup(t)
  const ctx = secureContext(t, team)
  const product = getProduct('procontent')!
  const oldGroupId = product.groupId
  product.groupId = -1001234567890
  t.after(() => { product.groupId = oldGroupId })
  const prop = await teamProPresenterScreen(10, teamId, ctx)
  const content = await teamContentScreen(10, teamId, ctx)
  assert.equal(prop.photo, './public/team-propresenter.png')
  assert.equal(content.photo, './public/team-content.png')
  assert.match(content.caption, /Контент для экранов\n\nПодписок 1\/5\n/)
  assert.ok(content.caption.indexOf('Подписок 1/5') < content.caption.indexOf('ProContent'))
  assert.ok(buttons(prop).some((button: any) => button.text === 'УСТРОЙСТВА'))
  assert.ok(buttons(prop).some((button: any) => button.text === 'Чат потока №2'))
  assert.match(prop.caption, /Логин: stream@example.com/)
  assert.match(prop.caption, /Пароль: secret-pass/)
  assert.match(prop.caption, /До: \d{2}\.\d{2}\.\d{4}/)
  assert.ok(prop.caption_entities?.some((entity: any) => entity.type === 'spoiler'))
  assert.ok(buttons(content).some((button: any) => button.text === 'ДОБАВИТЬ ПОДПИСКУ'))
  assert.equal(buttons(content).find((button: any) => button.text === 'Чат — ProContent')?.url, 'https://t.me/+protected--1001234567890')
  assert.ok(!buttons(content).some((button: any) => button.text.startsWith('Получить доступ —')))
  assert.match(content.caption, /❌ Нет/)
  assert.ok(buttons(prop).some((button: any) => button.text === '◀️ НАЗАД'))
  assert.ok(buttons(content).some((button: any) => button.text === '◀️ НАЗАД'))
})

test('ProPresenter profile reads updated stream details before devices are assigned', async (t) => {
  const team = setup(t)
  const ctx = secureContext(t, team)
  team.subscriptions.get('propresenter').meta = {
    flowNumber: 2,
    email: 'old@example.com',
    password: 'old-password',
    chatLink: 'https://t.me/old-chat',
  }
  ;(ProPresenterDeviceModel.find as any).mock.mockImplementation(() => ({ sort: async () => [] }))
  const streamQueries: any[] = []
  ;(ProPresenterStreamModel.find as any).mock.mockImplementation(async (query: any) => {
    streamQueries.push(query)
    return [{
      flowNumber: 2,
      email: 'new@example.com',
      password: 'new-password',
      chatLink: 'https://t.me/new-chat',
      chatId: -1009999999999,
      expiresAt: new Date(Date.now() + 40 * 86_400_000),
    }]
  })

  const screen = await teamProPresenterScreen(10, teamId, ctx)
  assert.deepEqual(streamQueries, [{ flowNumber: { $in: [2] } }])
  assert.match(screen.caption, /Логин: new@example.com/)
  assert.match(screen.caption, /Пароль: new-password/)
  assert.doesNotMatch(screen.caption, /old@example.com|old-password/)
  assert.equal(buttons(screen).find((button: any) => button.text === 'Чат потока №2')?.url, 'https://t.me/new-chat')
})

test('active subscription offers a protected chat link in the profile', async (t) => {
  const team = setup(t)
  const ctx = secureContext(t, team)
  const product = getProduct('procontent')!
  const oldGroupId = product.groupId
  product.groupId = -1001234567890
  t.after(() => { product.groupId = oldGroupId })
  const screen = await teamContentScreen(10, teamId, ctx)
  assert.equal(buttons(screen).find((button: any) => button.text === 'Чат — ProContent')?.url, 'https://t.me/+protected--1001234567890')
  assert.ok(!buttons(screen).some((button: any) => button.text.startsWith('Получить доступ —')))
})

test('ProPresenter credentials are restricted to team members', async (t) => {
  setup(t)
  await assert.rejects(() => teamProPresenterScreen(999, teamId), /только участникам команды/)
})

test('only the owner can invite a volunteer before buying a subscription', async t => {
  const team = setup(t, 2)
  team.subscriptions.clear()
  const canInvite = async (id: number) => buttons(await teamMembersScreen(id, teamId))
    .some((button: any) => parseCb(button.callback_data)?.s === 'add_volunteer')
  assert.equal(await canInvite(10), true)
  assert.equal(await canInvite(11), false)
})

test('member details page through more than five people without a membership cap', async (t) => {
  setup(t, 11)
  const first = await teamMembersScreen(10, teamId)
  const nextButton = buttons(first).find((button: any) => button.text === 'Следующие ▶️')
  assert.equal(parseCb(nextButton.callback_data)?.p, `${teamId}:1`)
  assert.match(first.caption, /Участников: 11/)
  assert.ok(buttons(first).some((button: any) => button.text === 'ДОБАВИТЬ УЧАСТНИКА'))
  const last = await teamMembersScreen(10, `${teamId}:2`)
  assert.ok(last.caption.length < 1024)
  assert.ok(buttons(last).some((button: any) => button.text === '◀️ Предыдущие'))
})

test('owner transfer offers active teammates with confirmation and hides from members', async (t) => {
  setup(t, 3)
  const members = await teamMembersScreen(10, teamId)
  assert.ok(buttons(members).some((button: any) => button.text === 'ПЕРЕДАТЬ ПРАВА' && button.icon_custom_emoji_id))
  const list = await teamOwnerTransferScreen(10, teamId)
  const option = buttons(list).find((button: any) => button.text === 'Участник 11')
  assert.equal(parseCb(option.callback_data)?.s, 'owner_ok')
  assert.ok(Buffer.byteLength(option.callback_data) <= 64)
  const confirm = await teamOwnerConfirmScreen(10, `${teamId}:11`)
  assert.equal(parseCb(buttons(confirm)[0].callback_data)?.a, 'own')
  assert.ok(Buffer.byteLength(buttons(confirm)[0].callback_data) <= 64)
  const memberView = await teamMembersScreen(11, teamId)
  assert.ok(!buttons(memberView).some((button: any) => button.text === 'ПЕРЕДАТЬ ПРАВА'))
  await assert.rejects(() => teamOwnerTransferScreen(11, teamId), /только администратор/)
})

test('a paid invite remains valid when the team already has five members', async (t) => {
  const team = setup(t, 5)
  t.mock.method(TeamInviteModel as any, 'findOne', async () => ({ status: 'active', teamId }))
  const check = await validateInvite('paid-code')
  assert.equal(check.ok, true)
  assert.equal(check.team, team)
})

test('Story Loop opens directly without a second access button', async (t) => {
  const team = setup(t)
  const ctx = secureContext(t, team)
  team.subscriptions.set('storyloops', { status: 'active', expiresAt: new Date(Date.now() + 86_400_000) })
  const product = getProduct('storyloops')!
  const oldGroupId = product.groupId
  product.groupId = -1009876543210
  t.after(() => { product.groupId = oldGroupId })
  const screen = await teamContentScreen(10, teamId, ctx)
  assert.equal(buttons(screen).find((button: any) => button.text === 'Чат — Story Loop')?.url, 'https://t.me/+protected--1009876543210')
  assert.ok(!buttons(screen).some((button: any) => button.text.startsWith('Получить доступ —')))
})

test('chat buttons depend on current subscription and active team membership', async (t) => {
  const team = setup(t, 2)
  const ctx = secureContext(t, team)
  const product = getProduct('procontent')!
  const oldGroupId = product.groupId
  product.groupId = -1001234567890
  t.after(() => { product.groupId = oldGroupId })
  assert.ok(buttons(await teamContentScreen(11, teamId, ctx)).some((button: any) => button.text === 'Чат — ProContent'))
  for (const screen of [teamContentScreen, teamMembersScreen, teamScreen])
    await assert.rejects(() => screen(999, teamId), /только участникам/)
  team.members[1].status = 'pending'
  for (const screen of [teamContentScreen, teamMembersScreen, teamScreen])
    await assert.rejects(() => screen(11, teamId), /только участникам/)
  team.subscriptions.get('procontent').expiresAt = new Date(0)
  assert.ok(!buttons(await teamContentScreen(10, teamId, ctx)).some((button: any) => button.text.startsWith('Чат —')))
})

test('all active content products show protected chat links', async (t) => {
  const team = setup(t)
  const ctx = secureContext(t, team)
  const ids = ['procontent', 'cmg', 'sunday_screens', 'cgs', 'storyloops']
  const oldGroupIds = ids.map(id => getProduct(id)!.groupId)
  t.after(() => ids.forEach((id, index) => { getProduct(id)!.groupId = oldGroupIds[index] }))
  for (const [index, id] of ids.entries()) {
    team.subscriptions.set(id, { status: 'active', expiresAt: new Date(Date.now() + 86_400_000) })
    getProduct(id)!.groupId = -1001234567890 - index
  }
  const screen = await teamContentScreen(10, teamId, ctx)
  const chats = buttons(screen).filter((button: any) => button.text.startsWith('Чат —'))
  assert.equal(chats.length, 5)
  for (const button of chats) assert.match(button.url, /^https:\/\/t\.me\/\+protected-/)
  assert.ok(!buttons(screen).some((button: any) => button.text.startsWith('Получить доступ —')))
})
