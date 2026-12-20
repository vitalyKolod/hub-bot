import { UserModel } from '../../models/User.js'
import { getOrCreateUser } from '../../services/user.service.js'
import { recordOperationalEvent } from '../../services/auditLog.service.js'

import { buildQuestionText } from './questions.js'
import { sendPrompt } from './ui.js'

export async function startRegistration(ctx: any, userId: number) {
  await getOrCreateUser(userId)
  const started = await UserModel.updateOne(
    { telegramId: userId, $or: [{ reg: 'none' }, { reg: null }] },
    { reg: 'in_progress', regStep: 'fio', username: ctx.from?.username || 'нету' }
  )
  if (started.modifiedCount) await recordOperationalEvent({
    type: 'user.registration_started', actorType: 'user', actorTelegramId: userId, targetUserId: userId,
  })

  await sendPrompt(ctx, userId, await buildQuestionText(userId))
}

export async function handleRegistrationText(ctx: any, userId: number, text: string) {
  const user = await getOrCreateUser(userId)
  if (user.reg !== 'in_progress') return

  const answer = text.trim()

  if (!answer) return sendPrompt(ctx, userId, await buildQuestionText(userId))
  switch (user.regStep) {
    case 'fio':
      if (answer.length < 3) {
        return sendPrompt(ctx, userId, 'Введите правильное ФИО')
      }

      await UserModel.updateOne(
        { telegramId: userId, reg: 'in_progress', regStep: user.regStep },
        { fio: answer, regStep: 'city' },
      )

      return sendPrompt(ctx, userId, await buildQuestionText(userId))

    case 'city':
      await UserModel.updateOne(
        { telegramId: userId, reg: 'in_progress', regStep: user.regStep },
        { city: answer, regStep: 'church' },
      )

      return sendPrompt(ctx, userId, await buildQuestionText(userId))

    case 'church':
      await UserModel.updateOne(
        { telegramId: userId, reg: 'in_progress', regStep: user.regStep },
        { church: answer, regStep: 'confirm_registration' },
      )

      return sendPrompt(ctx, userId, await buildQuestionText(userId))
  }
}
