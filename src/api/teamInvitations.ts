import { push } from '../services/hubNotice.js'
import { searchPeople } from './people.js'
import { PaymentModel } from '../models/Payment.js'
import { TeamInviteModel } from '../models/TeamInvite.js'
import { TeamModel } from '../models/Team.js'
import { UserModel } from '../models/User.js'
import { releaseTargetedInvite } from '../services/teamInvite.service.js'
import { WebError, type requireTeam } from './client.js'

const active = () => ({
  status: 'active' as const,
  $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
})
const searches = new Map<number, number[]>()

async function candidates(uid: number, input: unknown, excluded: number[]) {
  const now = Date.now()
  const recent = (searches.get(uid) || []).filter(t => now - t < 60000)
  if (recent.length >= 40) throw new WebError('Слишком много запросов. Повтори через минуту.', 429)
  searches.set(uid, [...recent, now])
  setTimeout(() => {
    if ((searches.get(uid)?.at(-1) || 0) <= now) searches.delete(uid)
  }, 60000).unref()
  const value = typeof input === 'string' ? input.trim().replace(/^@/, '') : ''
  if (value.length < 2 || value.length > 80) return { items: [] }
  return searchPeople(value, excluded)
}

type Team = Awaited<ReturnType<typeof requireTeam>>

export async function checkSeatPayment(teamId: string, recipient?: number) {
  if (await PaymentModel.exists({ teamId, productId: 'add_member', status: { $in: ['pending', 'processing'] },
    ...(recipient && { inviteRecipient: recipient }) }))
    throw new WebError('Оплата места уже на проверке. Дождись решения.', 409)
}

export async function checkRecipient(team: Team, target: unknown, purchase = false) {
  if (typeof target !== 'number' || !Number.isSafeInteger(target) || target <= 0)
    throw new WebError('Выбери участника из списка')
  if (target === team.ownerId || team.members.some(m => m.telegramId === target))
    throw new WebError('Этот человек уже в команде')
  const person = await UserModel.findOne({ reg: 'done', telegramId: target }).select('telegramId fio username -_id').lean()
  if (!person) throw new WebError('Участник не найден')
  if (await TeamInviteModel.exists({ teamId: team.id, recipient: target, ...active() }))
    throw new WebError('Этому человеку уже отправили приглашение', 409)
  await checkSeatPayment(team.id, purchase ? undefined : target)
  return person
}

export async function releaseInvite(code: string, recipient: number, reason?: string) {
  if (!await releaseTargetedInvite(code, recipient, reason))
    throw new WebError('Ответ на приглашение уже получен', 409)
}

export async function manageInvites(team: Awaited<ReturnType<typeof requireTeam>>, uid: number, body: Record<string, unknown>) {
  const teamId = team.id
  const filter = { teamId, ...active() }
  if (!body.action) {
    const slots = await TeamInviteModel.find(filter).sort({ createdAt: 1 }).lean()
    const people = await UserModel.find({ telegramId: { $in: slots.flatMap(s => s.recipient ? [s.recipient] : []) } })
      .select('telegramId fio username').lean()
    const names = new Map(people.map(p => [p.telegramId, p.fio || p.username]))
    return slots.map(slot => ({
      code: slot.code, reason: slot.declinedReason,
      recipient: slot.recipient ? names.get(slot.recipient) || 'Участник ХАБ' : null,
    }))
  }
  if (body.action === 'search') {
    return candidates(uid, body.query, [uid, ...team.members.map(m => m.telegramId)])
  }
  const code = typeof body.code === 'string' ? body.code : ''
  const slot = await TeamInviteModel.findOne({ ...filter, code })
  if (!slot) throw new WebError('Место уже занято или приглашение недоступно', 409)
  if (body.action === 'cancel' && slot.recipient) {
    await releaseInvite(code, slot.recipient)
    return { cancelled: true }
  }
  if (slot.recipient) throw new WebError('Участник уже приглашён', 409)
  if (body.action !== 'send') throw new WebError('Проверь получателя ещё раз')
  const person = await checkRecipient(team, body.target)
  try {
    const result = await TeamInviteModel.updateOne({ ...filter, code, recipient: null }, {
      $set: { recipient: person.telegramId, invitedBy: uid }, $unset: { declinedReason: 1 },
    })
    if (!result.modifiedCount) throw new WebError('Место уже занято', 409)
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new WebError('Этому человеку уже отправили приглашение', 409)
    throw error
  }
  push(person.telegramId, 'Приглашение в команду', '/?inbox=1')
  return { sent: true }
}

export async function invitationNotices(uid: number) {
  const slots = await TeamInviteModel.find({
    ...active(),
    $and: [{ $or: [{ recipient: uid }, { invitedBy: uid, recipient: null, declinedReason: { $type: 'string' } }] }],
  }).lean()
  if (!slots.length) return []
  const [teams, senders] = await Promise.all([
    TeamModel.find({ _id: { $in: slots.map(s => s.teamId) } }).select('name ownerId').lean(),
    UserModel.find({ telegramId: { $in: slots.flatMap(s => s.invitedBy ? [s.invitedBy] : []) } }).select('telegramId fio username').lean(),
  ])
  const notices = []
  for (const slot of slots) {
    const team = teams.find(t => String(t._id) === slot.teamId)
    const sender = senders.find(p => p.telegramId === slot.invitedBy)
    if (!team) continue
    if (!slot.recipient) {
      if (team.ownerId === uid && slot.declinedReason) notices.push({
        sourceId: String(slot._id), title: 'Приглашение в «' + team.name + '» отклонено',
        text: slot.declinedReason, time: slot.updatedAt, href: '/teams/' + slot.teamId,
      })
      continue
    }
    const by = sender?.fio || sender?.username || 'Администратор команды'
    notices.push({ sourceId: String(slot._id), title: 'Приглашение в «' + team.name + '»', text: by + ' приглашает тебя в команду',
      teamName: team.name, inviter: by, inviteCode: slot.code, time: slot.updatedAt })
  }
  return notices
}
