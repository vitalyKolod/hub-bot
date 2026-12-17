import assert from 'node:assert/strict'
import test from 'node:test'
import { TeamModel } from '../src/models/Team.js'
import { ProPresenterDeviceModel, ProPresenterDeviceRequestModel } from '../src/models/ProPresenterDevice.js'
import { ProPresenterStreamModel } from '../src/models/ProPresenterStream.js'
import { ProPresenterWaitlistModel } from '../src/models/ProPresenterWaitlist.js'
import { devicesScreen } from '../src/screens/devices.js'
import { handleDeviceCallback } from '../src/handlers/proPresenterDevice.handlers.js'

test.beforeEach((t) => {
  t.mock.method(ProPresenterWaitlistModel as any, 'find', () => ({ sort: async () => [], then: (resolve: any) => Promise.resolve([]).then(resolve) }))
})

test('owner device screen uses the supplied image and one compact action menu', async (t) => {
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Команда' }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [
    { id: '507f1f77bcf86cd799439011', name: 'MacBook', flowNumber: 2 },
  ] }))
  t.mock.method(ProPresenterDeviceRequestModel as any, 'find', () => ({ sort: async () => [] }))

  const screen = await devicesScreen(10, { teamId: '507f1f77bcf86cd799439010' })

  assert.equal(screen.photo, './public/devices.png')
  assert.match(screen.caption, /MacBook — поток №2/)
  const buttons = screen.keyboard.inline_keyboard.flat()
  assert.deepEqual(buttons.map((button) => button.text), [
    'Добавить устройство', 'Заменить устройство', 'Отказаться от устройства', '◀️ НАЗАД',
  ])
  assert.deepEqual(buttons.slice(0, 3).map((button) => button.icon_custom_emoji_id), [
    '5260251205682079529', '5303174911269818848', '5300821986451148615',
  ])
})

test('navigation passes team id as a string and an active volunteer can only view devices', async (t) => {
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Команда', members: [{ telegramId: 11, status: 'active' }] }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [
    { id: '507f1f77bcf86cd799439011', name: 'MacBook', flowNumber: 2 },
  ] }))
  t.mock.method(ProPresenterDeviceRequestModel as any, 'find', () => ({ sort: async () => [] }))

  const teamId = '507f1f77bcf86cd799439010'
  const owner = await devicesScreen(10, teamId)
  const volunteer = await devicesScreen(11, teamId)
  assert.match(volunteer.caption, /MacBook — поток №2/)
  assert.deepEqual(volunteer.keyboard.inline_keyboard.flat().map((button) => button.text), ['◀️ НАЗАД'])
  assert.ok(owner.keyboard.inline_keyboard.flat().some((button) => button.text === 'Добавить устройство'))
  await assert.rejects(() => devicesScreen(11, { teamId, step: 'add_flow' }), /только администратору/)
})

test('move destinations use the same three-column number grid as ProPresenter', async (t) => {
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Команда' }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterDeviceRequestModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterDeviceModel as any, 'findOne', async () => ({ id: '507f1f77bcf86cd799439011', name: 'MacBook', flowNumber: 2 }))
  t.mock.method(ProPresenterStreamModel as any, 'find', () => ({ sort: async () => [1, 3, 4, 5].map((flowNumber) => ({ flowNumber, status: 'active', capacity: 30 })) }))
  t.mock.method(ProPresenterDeviceModel as any, 'countDocuments', async () => 0)

  const screen = await devicesScreen(10, { teamId: '507f1f77bcf86cd799439010', step: 'move_flow', deviceId: '507f1f77bcf86cd799439011' })
  assert.deepEqual(screen.keyboard.inline_keyboard.map((row) => row.map((button) => button.text)), [
    ['1', '3', '4'], ['5'], ['‹ К устройствам'],
  ])
})

test('request confirmation button has no device icon', async (t) => {
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Команда' }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterDeviceRequestModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterDeviceModel as any, 'findOne', async () => ({ id: '507f1f77bcf86cd799439011', name: 'MacBook', flowNumber: 2 }))

  const screen = await devicesScreen(10, { teamId: '507f1f77bcf86cd799439010', step: 'release_confirm', deviceId: '507f1f77bcf86cd799439011' })
  const button = screen.keyboard.inline_keyboard[0][0]
  assert.equal(button.text, '✅ Отправить заявку')
  assert.equal(button.icon_custom_emoji_id, undefined)
})

test('old user move buttons cannot start a transfer', async () => {
  const answers: any[] = []
  const handled = await handleDeviceCallback({
    session: {},
    answerCallbackQuery: async (answer: any) => answers.push(answer),
  }, 'dv:ms:507f1f77bcf86cd799439010')
  assert.equal(handled, true)
  assert.match(answers[0].text, /недоступен/)
})

test('replacement is unavailable without devices and reserves devices with pending replacements', async (t) => {
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Команда' }))
  const find = t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [] }))
  t.mock.method(ProPresenterDeviceRequestModel as any, 'find', () => ({ sort: async () => [{ replacesDeviceId: '507f1f77bcf86cd799439011' }] }))
  const empty = await devicesScreen(10, '507f1f77bcf86cd799439010')
  assert.ok(empty.keyboard.inline_keyboard.flat().some((button: any) => button.callback_data?.startsWith('dv:xn:')))
  find.mock.mockImplementation(() => ({ sort: async () => [{ id: '507f1f77bcf86cd799439011', name: 'MacBook', flowNumber: 2 }] }))
  const selection = await devicesScreen(10, { teamId: '507f1f77bcf86cd799439010', step: 'replace_select' })
  assert.equal(selection.keyboard.inline_keyboard.flat().length, 1)
})

test('replacement selects exactly one device and confirmation has explicit cancellation', async (t) => {
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Команда' }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => [{ id: '507f1f77bcf86cd799439011', name: 'MacBook', flowNumber: 2, paidThrough: new Date('2099-01-01') }] }))
  t.mock.method(ProPresenterDeviceRequestModel as any, 'find', () => ({ sort: async () => [] }))
  const screen = await devicesScreen(10, { teamId: '507f1f77bcf86cd799439010', step: 'replace_confirm', deviceId: '507f1f77bcf86cd799439011', name: 'Windows' })
  assert.match(screen.caption, /☑ MacBook/)
  assert.match(screen.caption, /Windows/)
  assert.deepEqual(screen.keyboard.inline_keyboard.flat().map((button) => button.text), ['✅ Да, заменить', 'Нет, отмена'])
})
