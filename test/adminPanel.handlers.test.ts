import assert from 'node:assert/strict'
import test from 'node:test'

import { TeamModel } from '../src/models/Team.js'
import { UserModel } from '../src/models/User.js'
import { apCb } from '../src/constants/admin-panel.js'
import { AuditLogModel } from '../src/models/AuditLog.js'
import { ProPresenterWaitlistModel } from '../src/models/ProPresenterWaitlist.js'
import { ProPresenterRequestBatchModel } from '../src/models/ProPresenterRequestBatch.js'
import { ProPresenterStreamModel } from '../src/models/ProPresenterStream.js'
import { ProPresenterDeviceModel } from '../src/models/ProPresenterDevice.js'
import { ProPresenterRenewalCampaignModel, ProPresenterRenewalSeatModel } from '../src/models/ProPresenterRenewal.js'
import { ProductPriceModel } from '../src/models/ProductPrice.js'
import { PRODUCTS } from '../src/config/products.js'

process.env.ADMIN_IDS = '111,222'
process.env.ADMIN_GROUP_ID ||= '-100000000001'
process.env.CONTENT_GROUP_ID ||= '-100000000002'
process.env.SUPPORT_GROUP_ID ||= '-100000000003'
process.env.SUNDAY_SCREENS_GROUP_ID ||= '-100000000004'
process.env.PROP_WAITLIST_THREAD_ID ||= '10'
process.env.PROP_STREAM_VERIFY_THREAD_ID ||= '11'

const { handleAdminPanelCallback, handleAdminPanelText, showAdminPanelMenu, showAdminUserCard } = await import(
  '../src/handlers/adminPanel.handlers.js'
)
const { handleRenewalCallback } = await import('../src/handlers/proPresenterRenewal.handlers.js')

test('management menu uses only the configured custom icons on section buttons', async (t) => {
  t.mock.method(ProPresenterWaitlistModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterWaitlistModel as any, 'aggregate', async () => [{ _id: 21, count: 2 }])
  t.mock.method(ProPresenterRequestBatchModel as any, 'find', () => ({ lean: async () => [] }))
  const { ctx, edits } = callbackContext(111, apCb('menu'))
  await showAdminPanelMenu(ctx)
  const buttons = keyboardButtons(edits[0])
  const expected = new Map([
    ['Юзеры', '5440764424820377609'],
    ['Команды', '5296533616224906961'],
    ['Потоки ProPresenter', '5251272469175631339'],
    ['Заявки на поток №21 (2/10)', '6323602795123443087'],
    ['Потоки Яндекс 360', '5310051278464778081'],
    ['Администраторы', '5836690092306992715'],
  ])
  for (const [label, icon] of expected) {
    const button: any = buttons.find((item) => item.text === label)
    assert.equal(button?.icon_custom_emoji_id, icon)
    assert.doesNotMatch(label, /^[👥🏘📡📋👮]/u)
  }
  const subscriptionsButton: any = buttons.find((item) => item.text === '📦 Подписки')
  assert.equal(subscriptionsButton?.callback_data, apCb('subs'))
  assert.equal(subscriptionsButton?.icon_custom_emoji_id, undefined)
  assert.equal(buttons.find((item) => item.text === 'Потоки ProPresenter')?.callback_data, apCb('streams_home'))
  assert.deepEqual(
    edits[0].options.reply_markup.inline_keyboard.map((row: Array<{ text: string }>) => row.map((button) => button.text)),
    [
      ['Юзеры', 'Команды'],
      ['Потоки ProPresenter', 'Заявки на поток №21 (2/10)'],
      ['Туториалы', '📦 Подписки'],
      ['Потоки Яндекс 360'],
      ['Администраторы'],
      ['‹ Назад'],
    ]
  )
})

test('ProPresenter streams menu opens the list with custom status icons', async (t) => {
  const { ctx: home, edits: homeEdits } = callbackContext(111, apCb('streams_home'))
  await handleAdminPanelCallback(home, home.callbackQuery.data)
  assert.deepEqual(keyboardButtons(homeEdits[0]).map((button) => button.text), [
    'Потоки', '📊 Сборы', '➕ Новый поток', '‹ Меню',
  ])
  assert.equal(keyboardButtons(homeEdits[0])[0].icon_custom_emoji_id, '5251272469175631339')

  t.mock.method(ProPresenterStreamModel as any, 'find', () => ({
    sort: async () => [
      { flowNumber: 9, status: 'active' },
      { flowNumber: 10, status: 'closed' },
    ],
  }))
  t.mock.method(TeamModel as any, 'find', () => ({ select: () => ({ lean: async () => [] }) }))
  const { ctx: list, edits: listEdits } = callbackContext(111, apCb('streams'))
  await handleAdminPanelCallback(list, list.callbackQuery.data)
  const buttons = keyboardButtons(listEdits[0])
  assert.equal(buttons[0].icon_custom_emoji_id, '5433776994066111727')
  assert.equal(buttons[1].icon_custom_emoji_id, '5433942135558643707')
  assert.equal(buttons[0].callback_data, apCb('stream', 9))
  assert.equal(buttons[1].callback_data, apCb('stream', 10))
  assert.equal(buttons[2].callback_data, apCb('streams_home'))
  assert.ok(!buttons.some((button) => button.text.includes('Новый поток')))
})

test('renewal completion date is deleted and confirmed in the existing admin message', async (t) => {
  const campaignId = '507f1f77bcf86cd799439012'
  t.mock.method(ProPresenterRenewalCampaignModel as any, 'findById', async () => ({ id: campaignId, flowNumber: 9, status: 'active', cycleEndsAt: new Date('2027-01-01') }))
  t.mock.method(ProPresenterRenewalSeatModel as any, 'find', async () => [{ vote: 'yes', paymentStatus: 'paid', devices: [{ deviceId: 'device-1', active: true, paymentStatus: 'paid' }] }])
  const session: any = {}
  const { ctx: start, edits } = callbackContext(111, apCb('collection', campaignId, 'finish'), session)
  await handleAdminPanelCallback(start, start.callbackQuery.data)
  assert.equal(session.adminPanelInput.mode, 'renewal_date')
  assert.equal(session.adminPanelInput.sourceMessageId, 50)
  let deleted = 0
  const { ctx: input, replies } = textContext(111, '01.02.2028', session, edits)
  input.deleteMessage = async () => { deleted++ }
  await handleAdminPanelText(input)
  assert.equal(deleted, 1)
  assert.equal(replies.length, 0)
  assert.match(edits.at(-1)!.text, /Дата продления: 01\.02\.2028/)
  const confirm = keyboardButtons(edits.at(-1)!).find((button) => button.text === '✅ Дата верна')
  assert.ok(confirm?.callback_data?.endsWith(':finish'))
  assert.ok(Buffer.byteLength(confirm!.callback_data!) <= 64)
})

test('collections show started flows, including those without devices, and teams return to the collection card', async (t) => {
  const activeId = '507f1f77bcf86cd799439012'
  const paidId = '507f1f77bcf86cd799439013'
  const active: any = { id: activeId, flowNumber: 8, status: 'active', billingMode: 'team', groupMessageId: 100 }
  const paying: any = { id: paidId, flowNumber: 2, status: 'active', billingMode: 'team', groupMessageId: 101 }
  const notStarted: any = { id: '507f1f77bcf86cd799439014', flowNumber: 3, status: 'active', billingMode: 'team' }
  t.mock.method(ProPresenterRenewalCampaignModel as any, 'find', (query: any) => {
    assert.equal(query.status, 'active')
    assert.deepEqual(query.groupMessageId, { $gt: 0 })
    return { sort: () => ({ skip: () => ({ limit: async () => [active, paying] }) }) }
  })
  t.mock.method(ProPresenterRenewalCampaignModel as any, 'countDocuments', async () => 2)
  t.mock.method(ProPresenterRenewalCampaignModel as any, 'findById', async () => active)
  t.mock.method(ProPresenterRenewalSeatModel as any, 'find', async (query: any) => query.campaignId === paidId ? [
    { vote: 'none', paymentStatus: 'paid', devices: [{ active: true, paymentStatus: 'paid' }] },
    { vote: 'none', paymentStatus: 'none', devices: [{ active: true, paymentStatus: 'none' }] },
  ] : [])
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => ({ expiresAt: new Date('2027-01-01') }))
  t.mock.method(TeamModel as any, 'find', async () => [])

  const { ctx: list, edits: listEdits } = callbackContext(111, apCb('collections', 0))
  await handleAdminPanelCallback(list, list.callbackQuery.data)
  const listButtons = keyboardButtons(listEdits[0])
  assert.ok(listButtons.some((button) => button.text === '⏳ Поток №2 · 1/2'))
  assert.ok(listButtons.some((button) => button.text === '⏳ Поток №8 · 0/0'))
  assert.ok(!listButtons.some((button) => button.text.includes('Поток №3')))
  assert.ok(!listButtons.some((button) => /Собираются|Завершены/.test(button.text)))

  const { ctx: card, edits: cardEdits } = callbackContext(111, apCb('collection', activeId))
  await handleAdminPanelCallback(card, card.callbackQuery.data)
  const cardButtons = keyboardButtons(cardEdits[0])
  assert.ok(!cardButtons.some((button) => button.text.includes('Завершить сбор')))
  assert.ok(!cardButtons.some((button) => button.text.includes('дату продления')))
  assert.equal(cardButtons.find((button) => button.text === '👥 Команды потока')?.callback_data, apCb('collection', activeId, 'teams'))

  const { ctx: teams, edits: teamEdits } = callbackContext(111, apCb('collection', activeId, 'teams'))
  await handleAdminPanelCallback(teams, teams.callbackQuery.data)
  assert.equal(keyboardButtons(teamEdits[0]).find((button) => button.text === '‹ К сбору')?.callback_data, apCb('collection', activeId))
})

test('a completed collection stays accessible from its stream card', async (t) => {
  const campaignId = '507f1f77bcf86cd799439012'
  const campaign: any = { id: campaignId, flowNumber: 8, status: 'completed', targetEndsAt: new Date('2028-01-01') }
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => ({ flowNumber: 8, email: 'stream@example.com', password: 'pass',
    status: 'active', expiresAt: new Date('2028-01-01'), chatId: -1001234567890 }))
  t.mock.method(TeamModel as any, 'countDocuments', async () => 0)
  t.mock.method(TeamModel as any, 'find', async () => [])
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterRenewalCampaignModel as any, 'findOne', (query: any) => ({
    sort: async () => query.status === 'completed' ? campaign : null,
  }))
  t.mock.method(ProPresenterRenewalCampaignModel as any, 'findById', async () => campaign)
  t.mock.method(ProPresenterRenewalSeatModel as any, 'find', async () => [])

  const { ctx: stream, edits: streamEdits } = callbackContext(111, apCb('stream', 8))
  await handleAdminPanelCallback(stream, stream.callbackQuery.data)
  assert.equal(keyboardButtons(streamEdits[0]).find((button) => button.text === '📊 Последний завершённый сбор')?.callback_data,
    apCb('collection', campaignId))

  const { ctx: card, edits: cardEdits } = callbackContext(111, apCb('collection', campaignId))
  await handleAdminPanelCallback(card, card.callbackQuery.data)
  assert.equal(keyboardButtons(cardEdits[0]).find((button) => button.text === '‹ К потоку')?.callback_data, apCb('stream', 8))
})

test('renewal launch preview edits its original message even when the stream is unavailable', async (t) => {
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => null)
  const { ctx, edits, replies } = callbackContext(111, 'pr:a:preview:15')
  assert.equal(await handleRenewalCallback(ctx, ctx.callbackQuery.data), true)
  assert.equal(edits.length, 1)
  assert.equal(replies.length, 0)
  assert.match(edits[0].text, /Поток не найден/)
})

test('checking a stream from a reminder sends a separate admin message', async (t) => {
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => null)
  for (const data of ['pr:a:noticepreview:15', 'pr:a:preview:15']) {
    const { ctx, edits, replies } = callbackContext(111, data)
    ctx.callbackQuery.message.text = '🔔 Поток ProPresenter №15\nСрок подписки истёк.'
    assert.equal(await handleRenewalCallback(ctx, data), true)
    assert.equal(edits.length, 0)
    assert.equal(replies.length, 1)
    assert.match(replies[0].text, /Поток не найден/)
  }
})

test('an active stream with an expired old date can still start a renewal poll', async (t) => {
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => ({ flowNumber: 14, status: 'active',
    expiresAt: new Date('2026-01-01'), chatId: -1001234567890 }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', async () => [{ teamId: 'team-1', status: 'active' }])
  t.mock.method(TeamModel as any, 'find', () => ({ sort: async () => [{ _id: 'team-1' }] }))
  t.mock.method(ProPresenterRenewalCampaignModel as any, 'findOne', async () => null)
  const { ctx, edits, replies } = callbackContext(111, 'pr:a:preview:14')
  ctx.api.getChat = async () => ({ title: 'Поток 14' })
  await handleRenewalCallback(ctx, ctx.callbackQuery.data)
  assert.equal(replies.length, 0)
  assert.equal(edits.length, 1)
  assert.ok(keyboardButtons(edits[0]).some((button) => button.callback_data === 'pr:a:launch:14'))
})

type RecordedEdit = {
  chatId?: number
  messageId?: number
  text: string
  options: any
}

function callbackContext(
  adminId: number,
  data: string,
  session: Record<string, any> = {},
  messageId = 50
) {
  const edits: RecordedEdit[] = []
  const answers: any[] = []
  const replies: any[] = []
  const chat = { id: -900, type: 'supergroup' as const }
  const ctx: any = {
    from: { id: adminId },
    chat,
    callbackQuery: {
      data,
      message: { message_id: messageId, chat, date: 0, text: 'admin screen' },
    },
    session,
    editMessageText: async (text: string, options: any) => {
      edits.push({ text, options })
      return true
    },
    answerCallbackQuery: async (options?: any) => {
      answers.push(options)
      return true
    },
    reply: async (text: string, options: any) => {
      replies.push({ text, options })
      return { chat, message_id: 100 + replies.length }
    },
    api: {
      editMessageText: async (
        chatId: number,
        targetMessageId: number,
        text: string,
        options: any
      ) => {
        edits.push({ chatId, messageId: targetMessageId, text, options })
        return true
      },
      deleteMessage: async () => true,
    },
  }
  return { ctx, edits, answers, replies }
}

function textContext(
  adminId: number,
  text: string,
  session: Record<string, any>,
  edits: RecordedEdit[]
) {
  const replies: any[] = []
  const chat = { id: -900, type: 'supergroup' as const }
  const ctx: any = {
    from: { id: adminId },
    chat,
    deleteMessage: async () => true,
    message: { message_id: 80, date: 0, chat, from: { id: adminId }, text },
    session,
    api: {
      editMessageText: async (
        chatId: number,
        messageId: number,
        nextText: string,
        options: any
      ) => {
        edits.push({ chatId, messageId, text: nextText, options })
        return true
      },
      deleteMessage: async () => true,
    },
    reply: async (replyText: string, options: any) => {
      replies.push({ text: replyText, options })
      return { chat, message_id: 100 + replies.length }
    },
  }
  return { ctx, replies }
}

function keyboardButtons(edit: RecordedEdit) {
  return edit.options.reply_markup.inline_keyboard.flat() as Array<{
    text: string
    callback_data?: string
    url?: string
  }>
}

test('user card includes contact, create and delete actions in the expected order', async (t) => {
  const targetId = 6457509398
  const team = {
    _id: { toString: () => '507f1f77bcf86cd799439011' },
    name: 'Спасение (2.0)',
    ownerId: targetId,
  }
  t.mock.method(UserModel as any, 'findOne', async () => ({
    telegramId: targetId,
    fio: null,
    username: null,
    city: null,
    church: null,
    reg: 'in_progress',
  }))
  t.mock.method(TeamModel as any, 'find', async () => [team])

  const { ctx, edits } = callbackContext(111, apCb('u', targetId))
  assert.equal(await handleAdminPanelCallback(ctx, ctx.callbackQuery.data), true)
  assert.equal(edits.length, 1)
  assert.equal(edits[0].options.parse_mode, 'MarkdownV2')
  assert.match(edits[0].text, /in\\_progress/)
  assert.match(edits[0].text, /Спасение \\\(2\\\.0\\\)/)

  const buttons = keyboardButtons(edits[0])
  const labels = buttons.map((button) => button.text)
  assert.equal(buttons.some((button) => button.text === '💬 Написать пользователю'), false)
  assert.equal(buttons.find((button) => button.text === '👤 Открыть Telegram-профиль')?.url, `tg://user?id=${targetId}`)
  assert.ok(labels.indexOf('👥 Спасение (2.0)') < labels.indexOf('➕ Создать команду'))
  const yandexButton: any = buttons.find((button) => button.text === '➕ Добавить Яндекс 360')
  assert.equal(yandexButton?.callback_data, `y360:user:${targetId}`)
  assert.equal(yandexButton?.icon_custom_emoji_id, '5310051278464778081')
  assert.ok(labels.indexOf('➕ Создать команду') < labels.indexOf('➕ Добавить в команду'))
  assert.ok(labels.indexOf('🗑 Удалить юзера') < labels.indexOf('‹ К списку'))
  assert.equal(
    buttons.find((button) => button.text === '👥 Спасение (2.0)')?.callback_data,
    'ap:t:507f1f77bcf86cd799439011'
  )
})

test('delete action opens an explicit destructive confirmation for the same user', async (t) => {
  t.mock.method(UserModel as any, 'findOne', async () => ({
    telegramId: 700,
    fio: 'Иван Иванов',
  }))
  t.mock.method(TeamModel as any, 'find', async () => [
    { ownerId: 700 },
    { ownerId: 701 },
  ])

  const { ctx, edits } = callbackContext(111, apCb('u', 700, 'del'))
  await handleAdminPanelCallback(ctx, ctx.callbackQuery.data)

  assert.match(edits[0].text, /Это действие нельзя отменить/)
  assert.match(edits[0].text, /Собственные команды: 1/)
  assert.match(edits[0].text, /Участие в чужих командах: 1/)
  const confirm = keyboardButtons(edits[0]).find(
    (button) => button.text === '✅ Да, удалить полностью'
  )
  assert.equal(confirm?.callback_data, 'ap:u:700:del:yes')
})

test('manual create state remains isolated for two admins and refreshes the original cards', async (t) => {
  const users = new Map<number, any>([
    [1001, { telegramId: 1001, fio: 'Первый', city: '', church: '', reg: 'done' }],
    [1002, { telegramId: 1002, fio: 'Второй', city: '', church: '', reg: 'done' }],
  ])
  const teams: any[] = []
  let nextTeamId = 1

  t.mock.method(UserModel as any, 'findOne', async (filter: any) => users.get(filter.telegramId) || null)
  t.mock.method(UserModel as any, 'exists', async (filter: any) =>
    users.has(filter.telegramId) ? { _id: `user-${filter.telegramId}` } : null
  )
  t.mock.method(TeamModel as any, 'create', async (payload: any) => {
    const team = {
      _id: { toString: () => `team-${nextTeamId++}` },
      ...payload,
      createdAt: new Date(),
    }
    teams.push(team)
    return team
  })
  t.mock.method(TeamModel as any, 'findById', async (teamId: string) =>
    teams.find((team) => team._id.toString() === teamId)
  )
  t.mock.method(TeamModel as any, 'find', async (filter: any) => {
    const targetId = filter.$or[0].ownerId
    return teams.filter(
      (team) =>
        team.ownerId === targetId ||
        team.members.some((member: any) => member.telegramId === targetId)
    )
  })
  t.mock.method(console, 'info', () => {})
  t.mock.method(AuditLogModel as any, 'create', async (payload: any) => ({
    ...payload,
    createdAt: new Date(),
  }))

  const sessionA: Record<string, any> = {}
  const sessionB: Record<string, any> = {}
  const startA = callbackContext(111, apCb('u', 1001, 'ct', 'm'), sessionA, 61)
  const startB = callbackContext(222, apCb('u', 1002, 'ct', 'm'), sessionB, 62)

  await handleAdminPanelCallback(startA.ctx, startA.ctx.callbackQuery.data)
  await handleAdminPanelCallback(startB.ctx, startB.ctx.callbackQuery.data)
  assert.equal(sessionA.adminPanelInput.telegramId, 1001)
  assert.equal(sessionB.adminPanelInput.telegramId, 1002)

  const textB = textContext(222, ' Second   Team ', sessionB, startB.edits)
  const textA = textContext(111, ' Media   Team ', sessionA, startA.edits)
  assert.equal(await handleAdminPanelText(textB.ctx), true)
  assert.equal(await handleAdminPanelText(textA.ctx), true)

  assert.equal(sessionA.adminPanelInput, undefined)
  assert.equal(sessionB.adminPanelInput, undefined)
  assert.deepEqual(
    teams.map((team) => ({ name: team.name, ownerId: team.ownerId, member: team.members[0] })),
    [
      {
        name: 'Second Team',
        ownerId: 1002,
        member: { telegramId: 1002, role: 'owner', status: 'active' },
      },
      {
        name: 'Media Team',
        ownerId: 1001,
        member: { telegramId: 1001, role: 'owner', status: 'active' },
      },
    ]
  )
  assert.ok(startA.edits.some((edit) => edit.messageId === 61 && edit.text.includes('Media Team')))
  assert.ok(startB.edits.some((edit) => edit.messageId === 62 && edit.text.includes('Second Team')))
  assert.equal(textA.replies.length, 0)
  assert.equal(textB.replies.length, 0)
})

test('empty manual name keeps the same admin in input mode without creating a team', async (t) => {
  let createCalled = false
  t.mock.method(TeamModel as any, 'create', async () => {
    createCalled = true
    return null
  })
  const session = {
    adminPanelInput: {
      mode: 'create_team_name',
      telegramId: 1001,
      sourceChatId: -900,
      sourceMessageId: 61,
    },
  }
  const edits: RecordedEdit[] = []
  const { ctx, replies } = textContext(111, '   ', session, edits)

  assert.equal(await handleAdminPanelText(ctx), true)
  assert.equal(session.adminPanelInput.mode, 'create_team_name')
  assert.equal(createCalled, false)
  assert.equal(replies.length, 0)
  assert.match(edits[0].text, /не может быть пустым/)
})

test('new callback payloads remain below Telegram 64-byte limit and contain no profile data', () => {
  const targetId = Number.MAX_SAFE_INTEGER
  const callbacks = [
    apCb('u', targetId, 'ct'),
    apCb('u', targetId, 'ct', 'g'),
    apCb('u', targetId, 'ct', 'm'),
    apCb('u', targetId, 'del'),
    apCb('u', targetId, 'del', 'yes'),
    apCb('u', targetId),
  ]
  for (const callback of callbacks) {
    assert.ok(Buffer.byteLength(callback, 'utf8') <= 64)
    assert.doesNotMatch(callback, /Спасение|Краснодар|Иван/)
  }
})

test('non-admin callbacks are consumed and denied before any database access', async () => {
  const { ctx, answers } = callbackContext(999, apCb('u', 700, 'del'))
  assert.equal(await handleAdminPanelCallback(ctx, ctx.callbackQuery.data), true)
  assert.deepEqual(answers[0], { text: 'Нет доступа' })
})

test('support user card is sent separately and keeps the source audit message intact', async (t) => {
  t.mock.method(UserModel as any, 'findOne', async () => ({
    telegramId: 700,
    fio: 'Иван Иванов',
    username: 'ivan',
    city: 'Москва',
    church: 'ХАБ',
    reg: 'done',
  }))
  t.mock.method(TeamModel as any, 'find', async () => [])

  const { ctx, edits, replies } = callbackContext(111, 'support:profile:700')
  await showAdminUserCard(ctx, 700)

  assert.equal(edits.length, 0)
  assert.equal(replies.length, 1)
  assert.match(replies[0].text, /Иван Иванов/)
})

test('legacy ap callback in an existing audit message also opens a separate card', async (t) => {
  t.mock.method(UserModel as any, 'findOne', async () => ({
    telegramId: 700,
    fio: 'Иван Иванов',
    reg: 'done',
  }))
  t.mock.method(TeamModel as any, 'find', async () => [])

  const { ctx, edits, replies } = callbackContext(111, apCb('u', 700))
  ctx.chat.id = Number(process.env.SUPPORT_GROUP_ID)
  ctx.callbackQuery.message.message_thread_id = 390
  ctx.callbackQuery.message.reply_markup = {
    inline_keyboard: [[{ text: '👤 Пользователь', callback_data: apCb('u', 700) }]],
  }

  assert.equal(await handleAdminPanelCallback(ctx, ctx.callbackQuery.data), true)
  assert.equal(edits.length, 0)
  assert.equal(replies.length, 1)
})

test('private admin search edits its prompt and deletes the query without sending a result message', async (t) => {
  t.mock.method(TeamModel as any, 'find', () => ({ limit: async () => [{ _id: 'team-1', name: 'Спасение', members: [] }] }))
  const { ctx: prompt, edits, replies, } = callbackContext(111, apCb('search_t'))
  prompt.chat.type = 'private'
  await handleAdminPanelCallback(prompt, apCb('search_t'))
  assert.equal(prompt.session.adminPanelInput.sourceMessageId, 50)
  const { ctx, replies: results } = textContext(111, 'Спасение', prompt.session, edits)
  ctx.chat.type = 'private'
  const deleted: number[] = []
  ctx.deleteMessage = async () => { deleted.push(ctx.message.message_id) }
  await handleAdminPanelText(ctx)
  assert.deepEqual(deleted, [80])
  assert.equal(results.length, 0)
  assert.equal(replies.length, 0)
  assert.equal(edits.at(-1)?.messageId, 50)
  assert.equal(edits.at(-1)?.text, 'Найдено: 1')
  assert.equal(keyboardButtons(edits.at(-1)!)[0].callback_data, apCb('t', 'team-1'))
})

test('subscription price input is deleted and applied only after confirmation', async (t) => {
  const originalRub = PRODUCTS.procontent.priceRub
  const originalUsd = PRODUCTS.procontent.priceUsd
  let savedRub: number | undefined
  t.mock.method(ProductPriceModel as any, 'findOneAndUpdate', async (_filter: any, update: any) => { savedRub = update.$set.priceRub })
  try {
    const { ctx: prompt, edits } = callbackContext(111, apCb('sub', 'procontent', 'price'))
    prompt.chat.type = 'private'
    await handleAdminPanelCallback(prompt, prompt.callbackQuery.data)
    assert.equal(prompt.session.adminPanelInput.mode, 'edit_product_price')

    const { ctx: input } = textContext(111, '850 рублей', prompt.session, edits)
    input.chat.type = 'private'
    let deleted = false
    input.deleteMessage = async () => { deleted = true }
    await handleAdminPanelText(input)
    assert.equal(deleted, true)
    assert.equal(savedRub, undefined)
    assert.match(edits.at(-1)!.text, /850 ₽ — 8,5 \$/)
    assert.ok(keyboardButtons(edits.at(-1)!).some((button) => button.callback_data === apCb('sub', 'procontent', 'save', 850)))

    const { ctx: confirm } = callbackContext(111, apCb('sub', 'procontent', 'save', 850))
    await handleAdminPanelCallback(confirm, confirm.callbackQuery.data)
    assert.equal(savedRub, 850)
    assert.equal(PRODUCTS.procontent.priceUsd, 8.5)
  } finally {
    PRODUCTS.procontent.priceRub = originalRub
    PRODUCTS.procontent.priceUsd = originalUsd
  }
})

test('subscriptions show content products and list only active teams', async (t) => {
  t.mock.method(ProductPriceModel as any, 'find', () => ({ lean: async () => [] }))
  const { ctx: menu, edits: menuEdits } = callbackContext(111, apCb('subs'))
  await handleAdminPanelCallback(menu, menu.callbackQuery.data)
  const labels = keyboardButtons(menuEdits[0]).map((button) => button.text)
  assert.ok(labels.includes('ProContent'))
  assert.ok(labels.includes('Sunday Screens'))
  assert.equal(labels[0], 'ProPresenter Campus · Presenter')
  assert.deepEqual(labels.filter(label => label.startsWith('Хранилище')), [5,10,15,25,50,100].map(gb => 'Хранилище · ' + gb + ' ГБ · ' + gb + ' $'))

  t.mock.method(TeamModel as any, 'find', (filter: any) => {
    assert.equal(filter['subscriptions.procontent.status'], 'active')
    assert.ok(filter['subscriptions.procontent.expiresAt'].$gt instanceof Date)
    return { sort: () => ({ skip: () => ({ limit: async () => [{ _id: 'team-1', name: 'Команда' }] }) }) }
  })
  t.mock.method(TeamModel as any, 'countDocuments', async () => 1)
  const { ctx: teams, edits } = callbackContext(111, apCb('subteams', 'procontent', 0))
  await handleAdminPanelCallback(teams, teams.callbackQuery.data)
  assert.match(edits[0].text, /активные команды: 1/)
  assert.ok(keyboardButtons(edits[0]).some((button) => button.callback_data === apCb('subteam', 'procontent', 0, 'team-1')))
})

test('private admin validation errors edit the prompt and preserve retry state', async () => {
  const session = { adminPanelInput: { mode: 'assign_team_stream', teamId: 'team-1', sourceChatId: -900, sourceMessageId: 50 } }
  const edits: RecordedEdit[] = []
  const { ctx, replies } = textContext(111, 'invalid', session, edits)
  ctx.chat.type = 'private'
  ctx.deleteMessage = async () => true
  await handleAdminPanelText(ctx)
  assert.equal(replies.length, 0)
  assert.equal(edits[0].messageId, 50)
  assert.match(edits[0].text, /❌/)
  assert.equal(session.adminPanelInput.mode, 'assign_team_stream')
})

test('team devices show every flow, paginate, and return to the team', async (t) => {
  const { ProPresenterDeviceModel } = await import('../src/models/ProPresenterDevice.js')
  const { handleDeviceCallback } = await import('../src/handlers/proPresenterDevice.handlers.js')
  t.mock.method(TeamModel as any, 'findById', async () => ({ name: 'Спасение' }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', (filter: any) => {
    assert.deepEqual(filter, { teamId: 'team-1', status: 'active' })
    return { sort: async () => Array.from({ length: 21 }, (_, i) => ({ id: `device-${i}`, name: `PC-${i}`, flowNumber: i < 20 ? 10 : 11 })) }
  })
  const { ctx, edits } = callbackContext(111, 'dv:team_devices:team-1:1')
  await handleDeviceCallback(ctx, 'dv:team_devices:team-1:1')
  assert.match(edits[0].text, /Подтверждено: 21/)
  assert.match(edits[0].text, /PC-20 · поток №11/)
  assert.equal(keyboardButtons(edits[0]).at(-1)?.callback_data, apCb('t', 'team-1'))
  assert.ok(keyboardButtons(edits[0]).some(button => button.callback_data === 'dv:team_devices:team-1:0'))
  assert.ok(keyboardButtons(edits[0]).some(button => button.callback_data === 'dv:ad:device-20:t'))
  assert.ok(keyboardButtons(edits[0]).some(button => button.callback_data === 'dv:ta:team-1'))
})

test('admin add-device action has its own requested icon', async (t) => {
  const { ProPresenterDeviceModel } = await import('../src/models/ProPresenterDevice.js')
  const { ProPresenterStreamModel } = await import('../src/models/ProPresenterStream.js')
  const { handleDeviceCallback } = await import('../src/handlers/proPresenterDevice.handlers.js')
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => ({ flowNumber: 10 }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(TeamModel as any, 'find', async () => [])
  const { ctx, edits } = callbackContext(111, 'dv:admin:10')
  await handleDeviceCallback(ctx, 'dv:admin:10')
  const button: any = keyboardButtons(edits[0]).find(item => item.text === 'Добавить устройство')
  assert.equal(button.icon_custom_emoji_id, '5397916757333654639')
  assert.equal(button.callback_data, 'dv:aa:10')
})


test('group admin search deletes the query and edits the existing prompt', async (t) => {
  t.mock.method(UserModel as any, 'find', () => ({ limit: async () => [{ telegramId: 456, fio: 'User' }] }))
  const { ctx: prompt, edits } = callbackContext(111, apCb('search_u'))
  await handleAdminPanelCallback(prompt, apCb('search_u'))
  const { ctx, replies } = textContext(111, '456', prompt.session, edits)
  let deleted = false
  ctx.deleteMessage = async () => { deleted = true }
  await handleAdminPanelText(ctx)
  assert.equal(deleted, true)
  assert.equal(replies.length, 0)
  assert.equal(edits.at(-1)?.messageId, 50)
  assert.equal(edits.at(-1)?.text, 'Найдено: 1')
})

test('flow and team devices offer replacement and preserve their return route', async (t) => {
  const { ProPresenterDeviceModel } = await import('../src/models/ProPresenterDevice.js')
  const { handleDeviceCallback } = await import('../src/handlers/proPresenterDevice.handlers.js')
  t.mock.method(ProPresenterDeviceModel as any, 'findById', async () => ({ id: 'device-1', teamId: 'team-1', status: 'active', flowNumber: 10, name: 'PC', history: [] }))
  t.mock.method(TeamModel as any, 'findById', async () => ({ name: 'Team' }))
  for (const suffix of ['', ':t']) {
    const { ctx, edits } = callbackContext(111, `dv:ad:device-1${suffix}`)
    await handleDeviceCallback(ctx, `dv:ad:device-1${suffix}`)
    const buttons: any[] = keyboardButtons(edits[0])
    assert.equal(buttons.find(b => b.text === 'Удалить устройство').icon_custom_emoji_id, '5300821986451148615')
    assert.equal(buttons.find(b => b.text === 'Заменить устройство').callback_data, 'dv:axn:device-1' + suffix)
    if (suffix) assert.equal(buttons.find(b => b.text === 'Заменить устройство').icon_custom_emoji_id, '5303174911269818848')
    assert.equal(buttons.some(b => b.text === 'Перенести'), false)
  }
})

test('admin replacement keeps the device, flow, and payment and records the old name', async (t) => {
  const { ProPresenterDeviceModel, ProPresenterDeviceRequestModel } = await import('../src/models/ProPresenterDevice.js')
  const { ProPresenterRenewalSeatModel } = await import('../src/models/ProPresenterRenewal.js')
  const { adminReplaceDevice } = await import('../src/services/adminDevice.service.js')
  const id = '507f1f77bcf86cd799439011'
  t.mock.method(ProPresenterDeviceRequestModel as any, 'exists', async () => null)
  t.mock.method(ProPresenterRenewalSeatModel as any, 'exists', async () => null)
  t.mock.method(ProPresenterDeviceModel as any, 'findOne', async () => ({ _id: id, name: 'Old', flowNumber: 10, updatedAt: new Date(0) }))
  t.mock.method(ProPresenterDeviceModel as any, 'findOneAndUpdate', async (filter: any, update: any) => {
    assert.equal(filter._id, id)
    assert.deepEqual(update.$set, { name: 'New' })
    assert.equal(update.$push.history.previousName, 'Old')
    assert.equal(update.$push.history.fromFlow, 10)
    return { id, name: 'New', flowNumber: 10 }
  })
  const result = await adminReplaceDevice({ deviceId: id, teamId: 'team-1', name: 'New', adminId: 111 })
  assert.equal(result?.flowNumber, 10)
})

test('admin device name validation edits its prompt and deletes invalid input in a group', async () => {
  const { handleDeviceNameText } = await import('../src/handlers/proPresenterDevice.handlers.js')
  const edits: RecordedEdit[] = []
  const session = { deviceDraft: { mode: 'admin_name', teamId: 'team-1', flowNumber: 10, adminMessageId: 50, returnToTeam: true } }
  const { ctx, replies } = textContext(111, 'x', session, edits)
  let deleted = false
  ctx.deleteMessage = async () => { deleted = true }
  assert.equal(await handleDeviceNameText(ctx), true)
  assert.equal(deleted, true)
  assert.equal(replies.length, 0)
  assert.equal(edits[0].messageId, 50)
  assert.match(edits[0].text, /от 2 до 80/)
  assert.equal(keyboardButtons(edits[0])[0].callback_data, 'dv:team_devices:team-1')
})

test('stream assignment does not allow admin to edit the stream or manage collection dates', async () => {
  const { callbackPermission } = await import('../src/handlers/adminPanel.handlers.js')
  const { rolePermissions } = await import('../src/services/adminAccess.service.js')
  const admin = rolePermissions('admin')
  const plus = rolePermissions('adminPlus')
  for (const action of ['teams', 'addteam', 'addteam_pick'])
    assert.ok(admin.includes(callbackPermission('stream', ['1', action])!))
  for (const [scope, action] of [['stream_new', ''], ['stream', 'toggle'], ['stream', 'delete_confirm'],
    ['stream', 'edit'], ['collection', 'finish'], ['collection', 'date'], ['collection', 'dateok']]) {
    const permission = callbackPermission(scope, ['1', action])!
    assert.ok(!admin.includes(permission) && plus.includes(permission))
  }
})

test('Telegram saves a price for the selected storage package only', async t => {
  let saved: { productId: string; priceRub: number } | undefined
  t.mock.method(ProductPriceModel as any, 'find', () => ({ lean: async () => saved ? [saved] : [] }))
  t.mock.method(ProductPriceModel as any, 'findOneAndUpdate', async (filter: any, update: any) => {
    saved = { productId: filter.productId, priceRub: update.$set.priceRub }
  })
  const { ctx: prompt, edits } = callbackContext(111, apCb('sub', 'storage15', 'price'))
  prompt.chat.type = 'private'
  await handleAdminPanelCallback(prompt, prompt.callbackQuery.data)
  const { ctx: input } = textContext(111, '12,49', prompt.session, edits)
  input.chat.type = 'private'
  await handleAdminPanelText(input)
  assert.match(edits.at(-1)!.text, /15 ГБ/)
  const save = keyboardButtons(edits.at(-1)!).find(b => b.callback_data === apCb('sub','storage15','save',12.49))
  assert.ok(save)
  const { ctx: confirm } = callbackContext(111, save.callback_data!)
  await handleAdminPanelCallback(confirm, confirm.callbackQuery.data)
  assert.deepEqual(saved, { productId: 'campus.storage15', priceRub: 1249 })
})
