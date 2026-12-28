import crypto from 'crypto'
import { TeamInviteModel } from '../models/TeamInvite.js'
import { getTeamById } from './team.service.js'

function generateCode(): string {
  return crypto.randomBytes(4).toString('hex') // 8 символов, например "a1b2c3d4"
}

/**
 * Создать новое приглашение для команды.
 * createdBy — обычно администратор, который только что оплатил слот.
 */
export async function createTeamInvite(teamId: string, createdBy: number, paymentId?: string, recipient?: number) {
  if (paymentId) {
    return TeamInviteModel.findOneAndUpdate(
      { paymentId },
      { $setOnInsert: { teamId, code: generateCode(), status: 'active', createdBy, usedBy: null, paymentId,
        ...(recipient && { recipient, invitedBy: createdBy }) } },
      { upsert: true, new: true, runValidators: true }
    )
  }
  const code = generateCode()

  const invite = await TeamInviteModel.create({
    teamId,
    code,
    status: 'active',
    createdBy,
    usedBy: null,
  })

  return invite
}

/**
 * Найти приглашение по коду.
 */
export async function getInviteByCode(code: string) {
  return TeamInviteModel.findOne({ code })
}

/**
 * Проверить приглашение перед показом экрана "принять/отклонить".
 * Возвращает причину отказа, если что-то не так, либо ok: true + сам invite и team.
 */
export async function validateInvite(code: string, userId?: number) {
  const invite = await getInviteByCode(code)

  if (!invite || (invite.recipient && invite.recipient !== userId)) {
    return { ok: false, reason: 'not_found' as const }
  }

  if (invite.status === 'used') {
    return { ok: false, reason: 'used' as const }
  }

  // Старые приглашения могли иметь TTL. Новые ссылки остаются активными,
  // пока первый участник не примет приглашение.
  if (invite.status === 'expired' || (invite.expiresAt && invite.expiresAt < new Date())) {
    if (invite.status !== 'expired') {
      invite.status = 'expired'
      await invite.save()
    }
    return { ok: false, reason: 'expired' as const }
  }

  const team = await getTeamById(invite.teamId)

  if (!team) {
    return { ok: false, reason: 'team_not_found' as const }
  }

  return { ok: true as const, invite, team }
}

/**
 * Погасить приглашение — вызывается, когда человек реально жмёт "Принять".
 */
export async function consumeInvite(code: string, usedBy: number) {
  return TeamInviteModel.findOneAndUpdate(
    { code, status: 'active', recipient: { $in: [null, usedBy] },
      $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }] },
    { $set: { status: 'used', usedBy } },
    { new: true }
  )
}

/** Вернуть приглашение в работу, если добавление участника не сохранилось. */
export async function restoreInvite(code: string, usedBy: number) {
  return TeamInviteModel.updateOne(
    { code, status: 'used', usedBy },
    { $set: { status: 'active', usedBy: null } }
  )
}

/**
 * Все приглашения команды — пригодится для отображения статусов администратору.
 */
export async function getTeamInvites(teamId: string) {
  return TeamInviteModel.find({ teamId }).sort({ createdAt: -1 })
}

export async function releaseTargetedInvite(code: string, recipient: number, reason?: string) {
  const result = await TeamInviteModel.updateOne({ code, recipient, status: 'active' }, {
    $set: { code: generateCode(), recipient: null, declinedReason: reason || null },
    ...(!reason && { $unset: { invitedBy: 1 } }),
  })
  return !!result.modifiedCount
}

// A used invitation represents one occupied seat. Rotate its code before reusing it.
// Legacy and manually added members may predate the invitation record.
export async function releaseMemberSeat(teamId: string, ownerId: number, memberId: number) {
  const seat = await TeamInviteModel.findOneAndUpdate(
    { teamId, usedBy: memberId, status: 'used' },
    { $set: { status: 'active', code: generateCode(), createdBy: ownerId, usedBy: null, recipient: null, expiresAt: null },
      $unset: { declinedReason: 1, invitedBy: 1 } },
    { sort: { updatedAt: -1 }, returnDocument: 'after' },
  )
  return seat ?? createTeamInvite(teamId, ownerId)
}
