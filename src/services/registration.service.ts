import { UserModel } from '../models/User.js'
import { TeamModel } from '../models/Team.js'
import { createTeamForUser, generateTeamNameForUser } from './team.service.js'
import { auditLogService } from './auditLog.service.js'

type Profile = InstanceType<typeof UserModel>

export function missingRegistrationFields(profile: Pick<Profile, 'fio' | 'city' | 'church'>) {
  const missing = []
  if ((profile.fio?.trim().length || 0) < 3) missing.push('ФИО')
  if (!profile.city?.trim()) missing.push('город')
  if (!profile.church?.trim()) missing.push('церковь')
  return missing
}

export async function completeRegistration(profile: Profile, adminId?: number) {
  const { telegramId, fio, city, church, username, reg, regStep } = profile
  if (reg === 'done') return null
  const missing = missingRegistrationFields(profile)
  if (missing.length) throw new Error('Проверь данные профиля — ' + missing.join(', '))
  const result = await UserModel.updateOne(
    { telegramId, reg: { $ne: 'done' }, fio, city, church },
    { $set: { reg: 'done', regStep: 'done' } },
  )
  if (!result.modifiedCount) {
    if (await UserModel.exists({ telegramId, reg: 'done' })) return null
    throw new Error('Данные изменились. Открой профиль заново.')
  }
  let teamName
  try {
    const owned = await TeamModel.findOne({ ownerId: telegramId })
    const team = owned || await createTeamForUser({
      userId: telegramId, name: generateTeamNameForUser(profile), createdByAdminId: adminId,
    })
    teamName = team.name
  } catch (error) {
    await UserModel.updateOne({ telegramId, reg: 'done' }, { $set: { reg, regStep } })
    throw error
  }
  await auditLogService.createLog({
    type: 'user.registered', actorType: adminId ? 'admin' : 'user',
    actorTelegramId: adminId ?? telegramId, targetUserId: telegramId,
    metadata: { userName: fio, username, city, church },
  })
  return teamName
}
