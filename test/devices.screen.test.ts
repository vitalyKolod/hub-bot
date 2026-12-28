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

test('web device slots route replacement and release to the selected device and keep pending rows read-only', async t => {
  const { webNavigation } = await import('../src/state/ui.js')
  const teamId = 'a'.repeat(24)
  const id = 'b'.repeat(24)
  const rows = [{ id, name: 'Mac mini — ЦБ', flowNumber: 10 }]
  const pending: object[] = []
  const seats = [{ assignedFlowNumber: 10, deviceCount: 1 }]
  t.mock.method(TeamModel as any, 'findById', async () => ({ ownerId: 10, name: 'Команда' }))
  t.mock.method(ProPresenterWaitlistModel as any, 'find', () => ({ sort: async () => seats }))
  t.mock.method(ProPresenterDeviceModel as any, 'find', () => ({ sort: async () => rows }))
  t.mock.method(ProPresenterDeviceRequestModel as any, 'find', () => ({ sort: async () => pending }))
  const ui: import('../src/state/ui.js').UiState = { userId: 10, current: 'devices', stack: [] }
  async function load() {
    const screen = await webNavigation.run(ui, () => devicesScreen(10, teamId))
    assert.equal(ui.devicePanel?.view, 'devices')
    return { group: ui.devicePanel.flows[0], buttons: screen.keyboard.inline_keyboard.flat() }
  }
  const full = await load()
  assert.equal(full.group.add, undefined)
  const device = full.group.devices[0]
  assert.equal(full.buttons[device.replace!].callback_data, 'dv:xt:' + teamId + ':' + id)
  assert.equal(full.buttons[device.release!].callback_data, 'dv:rc:' + teamId + ':' + id)
  pending.push({ deviceId: id, action: 'release' })
  seats[0].deviceCount = 3
  const partial = await load()
  assert.equal(partial.group.total - partial.group.devices.length, 2)
  assert.equal(partial.group.devices[0].replace, undefined)
  assert.equal(partial.group.devices[0].release, undefined)
  pending.pop()
  rows.pop()
  seats[0].deviceCount = 1
  const empty = await load()
  assert.equal(empty.group.total, 1)
  assert.deepEqual(empty.buttons.map(b => b.text), ['Добавить устройство', '◀️ НАЗАД'])
})
