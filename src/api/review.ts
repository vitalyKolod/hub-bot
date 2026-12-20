import type { Api } from 'grammy'
import type { ResolvedAdminAccess } from '../services/adminAccess.service.js'
import { ProPresenterVerificationModel } from '../models/ProPresenterVerification.js'
import { ProPresenterDeviceModel, ProPresenterDeviceRequestModel } from '../models/ProPresenterDevice.js'
import { getProduct } from '../config/products.js'
import { PaymentModel } from '../models/Payment.js'
import { ProPresenterWaitlistModel } from '../models/ProPresenterWaitlist.js'
import { UserModel } from '../models/User.js'
import { Yandex360MemberModel, Yandex360StreamModel, Yandex360RequestModel } from '../models/Yandex360.js'
import { TeamModel } from '../models/Team.js'
import { syncRenewalSummary } from '../services/proPresenterRenewal.service.js'
import { WebError } from './client.js'
import { checkBotEnvironment } from './workflows.js'
import { ADMIN_GROUP_ID } from '../config/env.js'

export async function reviewQueue(access: ResolvedAdminAccess, params = new URLSearchParams()) {
  if (!access.permissions.includes('review.manage')) throw new WebError('Недостаточно прав', 403)
  const kind = params.get('kind') || 'all'
  const status = params.get('status') || 'pending'
  const topics = ['all', 'stream', 'device']
  if (access.permissions.includes('payments.view')) topics.push('payment')
  if (access.permissions.includes('yandex.manage')) topics.push('yandex')
  if (access.permissions.includes('requests.view')) topics.push('waitlist')
  const include = (topic: string) => topics.includes(topic) && (kind === 'all' || kind === topic)
  if (!topics.includes(kind) || (status !== 'all' && status !== 'pending' && status !== 'accepted' && status !== 'rejected'))
    throw new WebError('Проверь фильтры')
  const size = 20
  const page = Math.max(0, Math.min(10000, parseInt(params.get('page') || '0', 10) || 0))
  const limit = (page + 1) * size
  const deviceFilter = status === 'all' ? {} : { status: status === 'accepted' ? 'approved' : status } as const
  const streamFilter = status === 'all' ? {} : { status } as const
  const waitFilter = status === 'all' ? {} : {
    status: status === 'accepted' ? 'assigned' : status === 'rejected' ? 'cancelled' : 'pending',
  } as const
  const paymentFilter = status === 'pending' ? { status: { $in: ['pending' as const, 'processing' as const] } } : streamFilter
  const [deviceRows, streamRows, deviceCount, streamCount, wait, waitCount, emails, emailCount, payments, paymentCount] = await Promise.all([
    include('device') ? ProPresenterDeviceRequestModel.find(deviceFilter).sort({ _id: -1 }).limit(limit) : [],
    include('stream') ? ProPresenterVerificationModel.find(streamFilter).sort({ _id: -1 }).limit(limit) : [],
    include('device') ? ProPresenterDeviceRequestModel.countDocuments(deviceFilter) : 0,
    include('stream') ? ProPresenterVerificationModel.countDocuments(streamFilter) : 0,
    include('waitlist') ? ProPresenterWaitlistModel.find(waitFilter).sort({ _id: -1 }).limit(limit) : [],
    include('waitlist') ? ProPresenterWaitlistModel.countDocuments(waitFilter) : 0,
    include('yandex') ? Yandex360RequestModel.find(deviceFilter).sort({ _id: -1 }).limit(limit) : [],
    include('yandex') ? Yandex360RequestModel.countDocuments(deviceFilter) : 0,
    include('payment') ? PaymentModel.find(paymentFilter).select('-receipt').sort({ _id: -1 }).limit(limit) : [],
    include('payment') ? PaymentModel.countDocuments(paymentFilter) : 0,
  ])
  const requests = [...deviceRows, ...streamRows, ...wait, ...emails, ...payments]
    .sort((a, b) => b.id.localeCompare(a.id)).slice(page * size, limit)
  const devices = requests.filter(r => 'action' in r).filter(r => r.status === 'pending')
  const replacements = devices.flatMap((r) =>
    r.action === 'add' && r.replacesDeviceId && /^[a-f0-9]{24}$/i.test(r.replacesDeviceId)
      ? [r.replacesDeviceId]
      : [],
  )
  const mail = requests.filter(r => 'proposedEmail' in r)
  const [members, streams, teams, originals] = await Promise.all([
    mail.length ? Yandex360MemberModel.find({ _id: { $in: mail.map(r => r.memberId) } }).select('name streamId telegramId') : [],
    mail.length ? Yandex360StreamModel.find({ _id: { $in: mail.map(r => r.streamId) } }).select('name') : [],
    TeamModel.find({ _id: { $in: requests.flatMap(r => 'teamId' in r ? [r.teamId] : []).filter(id => /^[a-f0-9]{24}$/i.test(id)) } }).select('name ownerId'),
    replacements.length
      ? ProPresenterDeviceModel.find({ _id: { $in: replacements }, status: 'active' }).select('name teamId flowNumber')
      : [],
  ])
  const byTeam = new Map(teams.map(t => [t.id, t]))
  const ids = new Set([...teams.map(t => t.ownerId), ...members.map(m => m.telegramId),
    ...requests.flatMap(r => [
      'requestedBy' in r ? r.requestedBy : 'userId' in r ? r.userId : null,
      'decidedBy' in r ? r.decidedBy : 'adminId' in r ? r.rejectedBy || r.adminId : null,
    ])].filter((id): id is number => !!id))
  const profiles = access.permissions.includes('users.view') && ids.size
    ? await UserModel.find({ telegramId: { $in: [...ids] } }).select('telegramId fio username city church createdAt -_id').lean() : []
  const people = new Map(profiles.map(user => [user.telegramId, user]))
  const person = (id?: number | null) => id && access.permissions.includes('users.view')
    ? people.get(id) || { telegramId: id } : undefined
  const active = new Map(originals.map((d) => [d.id, d]))
  const items = requests.map((r) => {
    const current = 'teamId' in r ? byTeam.get(r.teamId) : undefined
    const member = 'proposedEmail' in r ? members.find(m => m.id === String(r.memberId) && String(m.streamId) === String(r.streamId)) : undefined
    const base = {
      id: r.id, createdAt: r.createdAt,
      teamId: access.permissions.includes('teams.view') ? current?.id : undefined,
      owner: access.permissions.includes('teams.view') ? person(current?.ownerId) : undefined,
      applicant: person('userId' in r ? r.userId : 'requestedBy' in r ? r.requestedBy : member?.telegramId),
      reviewer: person('decidedBy' in r ? r.decidedBy : 'adminId' in r ? r.rejectedBy || r.adminId : null),
    }
    if ('proposedEmail' in r) return {
      ...base, kind: 'yandex', member: member?.name, team: streams.find(s => s.id === String(r.streamId))?.name || 'Яндекс 360', title: (r.oldEmailId ? 'Замена' : 'Подключение') + ' · ' + r.proposedEmail,
      status: r.status === 'approved' ? 'accepted' : r.status, decidedBy: r.decidedBy, decidedAt: r.decidedAt,
    }
    const team = current?.name || r.teamId
    if ('productId' in r) return {
      ...base, kind: 'payment', team: access.permissions.includes('teams.view') ? team : 'Платёж',
      operation: r.operation === 'renewal' ? 'Продление' : 'Покупка', method: r.paymentMethod,
      quantity: r.renewalDeviceIds?.length || undefined,
      product: r.productId, title: (r.campus?.title || getProduct(r.productId)?.name || r.productId) + ' · ' + r.amount + (r.currency === 'rub' ? ' ₽' : ' $'),
      status: r.status, decidedBy: r.rejectedBy || r.adminId, decidedAt: r.rejectedAt || r.acceptedAt,
      rejectionReason: r.rejectionReason,
    }
    if ('deviceCount' in r) return {
      ...base, kind: 'waitlist', team, decidedAt: r.updatedAt,
      title: 'Новый поток' + (r.assignedFlowNumber ? ' №' + r.assignedFlowNumber : '') + ' · устройств: ' + r.deviceCount + (r.unitCents ? ' · ' + r.unitCents * r.deviceCount / 100 + ' $' : ''),
      status: r.status === 'assigned' ? 'accepted' : r.status === 'cancelled' ? 'rejected' : 'pending',
    }
    const item = { ...base, team,
      status: r.status === 'approved' ? 'accepted' : r.status,
      decidedBy: r.decidedBy, decidedAt: 'decidedAt' in r ? r.decidedAt : r.updatedAt,
      rejectionReason: 'rejectionReason' in r ? r.rejectionReason : undefined }
    if ('flowNumber' in r)
      return { ...item, kind: 'stream', title: 'Подтверждение участия в потоке №' + r.flowNumber }
    const details = r.deviceName + (r.action === 'move' ? ' · из потока №' + r.fromFlow + ' в №' + r.toFlow
      : ' · поток №' + (r.toFlow || r.fromFlow))
    if (r.action === 'add' && r.replacesDeviceId) {
      if (r.status !== 'pending') return { ...item, kind: 'device', deviceId: r.replacesDeviceId, title: 'Замена устройства · ' + details }
      const old = active.get(r.replacesDeviceId.toLowerCase())
      const valid = old && old.teamId === r.teamId && old.flowNumber === r.toFlow
      return {
        ...item,
        kind: 'device', deviceId: valid ? r.replacesDeviceId : undefined,
        title: 'Замена устройства · ' + (valid ? old.name + ' на ' : '') + details,
        blockedReason: valid ? undefined : 'В этом потоке больше нет устройства для замены. Заявку нужно отклонить, чтобы администратор команды мог подать новую.',
      }
    }
    const action = { add: 'Добавить', release: 'Освободить', move: 'Перенести' }[r.action]
    return { ...item, kind: 'device', deviceId: r.deviceId, title: action + ' · ' + details }
  })
  return { items, total: deviceCount + streamCount + waitCount + emailCount + paymentCount, size }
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
  if (!access.permissions.includes('review.manage'))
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
