import type { Api } from 'grammy'
import type { ResolvedAdminAccess } from '../services/adminAccess.service.js'
import { ProPresenterVerificationModel } from '../models/ProPresenterVerification.js'
import { ProPresenterDeviceRequestModel } from '../models/ProPresenterDevice.js'
import { TeamModel } from '../models/Team.js'
import { syncRenewalSummary } from '../services/proPresenterRenewal.service.js'
import { WebError } from './client.js'
import { checkBotEnvironment } from './workflows.js'
import { ADMIN_GROUP_ID } from '../config/env.js'

export async function reviewQueue(access: ResolvedAdminAccess) {
  const [devices, streams] = await Promise.all([
    access.permissions.includes('requests.view')
      ? ProPresenterDeviceRequestModel.find({ status: 'pending' })
      : [],
    access.permissions.includes('streams.view')
      ? ProPresenterVerificationModel.find({ status: 'pending' })
      : [],
  ])
  const teams = await TeamModel.find({ _id: { $in: [...devices, ...streams].map((r) => r.teamId) } }).select(
    'name',
  )
  const names = new Map(teams.map((t) => [t.id, t.name]))
  return [...devices, ...streams].map((r) => ({
    id: r.id,
    team: names.get(r.teamId) || r.teamId,
    createdAt: r.createdAt,
    kind: 'flowNumber' in r ? 'stream' : 'device',
    title:
      'flowNumber' in r
        ? 'Подтверждение участия в потоке №' + r.flowNumber
        : { add: 'Добавить', release: 'Освободить', move: 'Перенести' }[r.action] +
          ' · ' +
          r.deviceName +
          ' · поток №' +
          (r.toFlow || r.fromFlow),
  }))
}

export type Review = {
  kind: 'stream' | 'device'
  id: string
  teamId: string
  flowNumber?: number
  messageId: number
  accept: boolean
  owner: number
}
export async function reviewAction(api: Api, access: ResolvedAdminAccess, body: Record<string, unknown>) {
  if (
    !body ||
    typeof body.id !== 'string' ||
    !/^[a-f0-9]{24}$/.test(body.id) ||
    typeof body.accept !== 'boolean' ||
    (body.kind !== 'device' && body.kind !== 'stream')
  )
    throw new WebError('Проверь данные заявки')
  if (!access.permissions.includes(body.kind === 'device' ? 'requests.edit' : 'streams.edit'))
    throw new WebError('Недостаточно прав', 403)
  const request =
    body.kind === 'device'
      ? await ProPresenterDeviceRequestModel.findById(body.id)
      : await ProPresenterVerificationModel.findById(body.id)
  if (!request || request.status !== 'pending' || !request.adminMessageId)
    throw new WebError('Заявка недоступна или уже обработана', 409)
  const team = await TeamModel.findById(request.teamId)
  if (!team) throw new WebError('Команда не найдена', 404)
  checkBotEnvironment()
  const adapter: { decide: (api: Api, uid: number, r: Review) => Promise<void> } = await import(
    new URL('../adapters/web.js', import.meta.url).href
  )
  await adapter.decide(api, access.telegramId, {
    kind: body.kind,
    id: body.id,
    teamId: request.teamId,
    flowNumber: 'flowNumber' in request ? request.flowNumber : undefined,
    messageId: request.adminMessageId,
    owner: team.ownerId,
    accept: body.accept,
  })
  return { ok: true }
}
export async function syncPayment(
  api: Api,
  payment: { renewalCampaignId?: string; telegramAdminMessageId?: number },
) {
  if (payment.renewalCampaignId)
    await syncRenewalSummary(api, payment.renewalCampaignId).catch(() =>
      console.warn('Renewal summary update failed'),
    )
  if (
    !payment.telegramAdminMessageId ||
    !process.env.PAYMENT_CARD ||
    !process.env.PAYMENT_SBP ||
    !process.env.PAYMENT_RECEIVER_NAME ||
    !process.env.ADMIN_ID
  )
    return
  const adapter = await import(new URL('../handlers/payment.handlers.js', import.meta.url).href)
  await api
    .editMessageReplyMarkup(ADMIN_GROUP_ID, payment.telegramAdminMessageId, {
      reply_markup: await adapter.fullAdminPaymentKeyboard(payment),
    })
    .catch(() => console.warn('Payment keyboard update failed'))
}
