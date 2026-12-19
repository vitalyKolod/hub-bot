import test from 'node:test'
import assert from 'node:assert/strict'
import { advanceDeletion, deletionKey, startDeletion } from '../src/services/teamDeletion.js'
import { addMemberToTeam } from '../src/services/team.service.js'
import { UserModel } from '../src/models/User.js'

test('team deletion requires a fresh delay, two distinct tokens and a matching actor', t => {
  let now = 0
  t.mock.method(Date, 'now', () => now)
  const key = deletionKey('web', false, 1, 'team')
  const old = startDeletion(key)
  now = 5000
  assert.ok(advanceDeletion(key, old, 'cancel'))
  const first = startDeletion(key)
  now += 4999
  assert.equal(advanceDeletion(key, first, 'confirm'), false)
  now++
  assert.equal(advanceDeletion(key, old, 'confirm'), false)
  assert.equal(advanceDeletion(key, first, 'delete'), false)
  assert.equal(advanceDeletion(deletionKey('web', false, 2, 'team'), first, 'confirm'), false)
  const final = advanceDeletion(key, first, 'confirm')
  assert.equal(typeof final, 'string')
  assert.equal(advanceDeletion(key, first, 'delete'), false)
  assert.ok(advanceDeletion(key, final, 'delete'))
  assert.equal(advanceDeletion(key, final, 'delete'), false)
})

test('incomplete registration prevents joining even with an existing invite', async t => {
  t.mock.method(UserModel, 'exists', async () => null)
  await assert.rejects(addMemberToTeam('team', 123), /регистрацию/)
})

test('a stale Telegram wait button can reach the last confirmation only after the delay', async t => {
  const { confirmTeamDeletion } = await import('../src/handlers/teamDeletion.js')
  let now = 0
  t.mock.method(Date, 'now', () => now)
  const key = deletionKey('bot', false, 42, 'example')
  const token = startDeletion(key)
  const messages: string[] = []
  const ctx = {
    from: { id: 42 },
    answerCallbackQuery: async ({ text }: { text: string }) => messages.push(text),
    editMessageCaption: async ({ caption }: { caption: string }) => messages.push(caption),
  }
  const unexpected = async () => assert.fail('Unexpected deletion or cancellation')
  const tap = () => confirmTeamDeletion(ctx as any, 'example', 'Тест', false, 'wait', token, unexpected, unexpected)
  await tap()
  assert.match(messages[0], /Подождите/)
  now += 5000
  await tap()
  assert.match(messages[1], /последнее подтверждение/)
  await tap()
  assert.match(messages[2], /устарело/)
})
