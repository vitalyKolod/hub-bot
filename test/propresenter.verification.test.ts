import assert from 'node:assert/strict'
import test from 'node:test'
import { TeamModel } from '../src/models/Team.js'
import { ProPresenterStreamModel } from '../src/models/ProPresenterStream.js'
import { ProPresenterVerificationModel } from '../src/models/ProPresenterVerification.js'
import { ProPresenterDeviceModel } from '../src/models/ProPresenterDevice.js'
import { AuditLogModel } from '../src/models/AuditLog.js'
import { handlePropVerifyAccept, handlePropVerifyReject } from '../src/handlers/propresenter.handlers.js'

test('a verification decision can be corrected without losing the previous subscription', async (t) => {
  process.env.ADMIN_IDS = '99'
  const teamId = '507f1f77bcf86cd799439020'
  const oldSubscription = { status: 'active', expiresAt: new Date('2027-01-01'), meta: { flowNumber: 8 } }
  const team: any = { ownerId: 10, name: 'Команда', subscriptions: new Map([['propresenter', oldSubscription]]), async save() {} }
  let decision: any = null
  t.mock.method(TeamModel as any, 'findById', async () => team)
  t.mock.method(ProPresenterStreamModel as any, 'findOne', async () => ({ flowNumber: 9, email: 'test@example.com', password: 'test', expiresAt: new Date('2028-01-01') }))
  t.mock.method(ProPresenterVerificationModel as any, 'findOne', async () => decision)
  t.mock.method(ProPresenterVerificationModel as any, 'findOneAndUpdate', async (_filter: any, update: any) => {
    decision = { ...decision, ...update.$set }
    return decision
  })
  t.mock.method(ProPresenterDeviceModel as any, 'exists', async () => false)
  t.mock.method(AuditLogModel as any, 'create', async (value: any) => value)
  const edits: any[] = []
  const ctx: any = { chat: { id: Number(process.env.ADMIN_GROUP_ID) }, from: { id: 99 },
    api: { async sendMessage() {}, async editMessageText(_chat: any, _id: any, text: string, options: any) { edits.push({ text, options }) } },
    async answerCallbackQuery() {} }
  const caption = `Заявка на проверку\nID: 10\nTeam ID: ${teamId}\nFLOW_NUMBER:9`

  await handlePropVerifyAccept(ctx, `${teamId}:9`, caption, 77)
  assert.equal(team.subscriptions.get('propresenter').meta.flowNumber, 9)
  assert.equal(decision.status, 'accepted')
  assert.equal(decision.previousSubscription.meta.flowNumber, 8)
  assert.equal(edits.at(-1).options.reply_markup.inline_keyboard[0][0].text, '↩️ Изменить решение')

  await handlePropVerifyReject(ctx, `${teamId}:9`, `${caption}\n\n✅ Подтверждено!`, 77)
  assert.equal(team.subscriptions.get('propresenter').meta.flowNumber, 8)
  assert.equal(decision.status, 'rejected')
})
