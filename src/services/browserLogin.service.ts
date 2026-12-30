import { createHash, createHmac, randomBytes, randomInt } from 'node:crypto'
import mongoose from 'mongoose'
import { getAdminAccess } from './adminAccess.service.js'
import { UserModel } from '../models/User.js'

export const loginSeconds = 600
export const sessionSeconds = 7 * 86400
const expiry = { type: Date, required: true, expires: 0 } as const
const Login = mongoose.model(
  'HubLoginChallenge',
  new mongoose.Schema({
    ticket: { type: String, required: true, unique: true },
    telegramId: Number,
    proof: String,
    attempts: { type: Number, default: 0 },
    expiresAt: expiry,
  }),
)
const Session = mongoose.model(
  'HubBrowserSession',
  new mongoose.Schema({
    digest: { type: String, required: true, unique: true },
    telegramId: { type: Number, required: true },
    expiresAt: expiry,
  }),
)
const random = () => randomBytes(32).toString('base64url')
const digest = (raw: string) => createHash('sha256').update(raw).digest('base64url')
const proof = (token: string, ticket: string, code: string) =>
  createHmac('sha256', token)
    .update('hub-login:' + ticket + ':' + code)
    .digest('hex')
const active = () => ({ expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } })

// The bot gets the public ticket. Redeeming a code requires the original browser secret.
export async function beginLogin(previous?: string) {
  if (previous) {
    const current = await Login.findOne({ ticket: digest(previous), ...active() }).lean()
    if (current)
      return {
        secret: previous,
        ticket: current.ticket,
        expiresAt: current.expiresAt,
        issued: !!current.telegramId,
      }
  }
  const secret = random()
  const ticket = digest(secret)
  const expiresAt = new Date(Date.now() + loginSeconds * 1000)
  await Login.create({ ticket, expiresAt })
  return { secret, ticket, expiresAt, issued: false }
}
export async function cancelLogin(secret: string) {
  await Login.deleteOne({ ticket: digest(secret) })
}
export async function pendingLogin(ticket: string) {
  return !!(await Login.exists({ ticket, telegramId: null, ...active() }))
}
export async function issueCode(ticket: string, telegramId: number, token: string) {
  if (!(await UserModel.exists({ telegramId, reg: 'done' }))) return null
  const code = String(randomInt(1000000)).padStart(6, '0')
  const result = await Login.findOneAndUpdate(
    { ticket, telegramId: null, ...active() },
    { $set: { telegramId, proof: proof(token, ticket, code) } },
    { returnDocument: 'after' },
  )
  return result ? { code, expiresAt: result.expiresAt } : null
}
export async function redeemCode(secret: string, code: string, token: string) {
  const ticket = digest(secret)
  const expected = proof(token, ticket, code)
  // Only one request can consume a valid challenge, even across API replicas.
  const login = await Login.findOneAndDelete({ ticket, proof: expected, ...active() })
  if (!login?.telegramId) {
    const wrong = await Login.findOneAndUpdate(
      { ticket, proof: { $exists: true, $ne: expected }, ...active() },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after' },
    )
    if (wrong && wrong.attempts < 5) return { status: 'wrong' } as const
    if (!wrong && (await pendingLogin(ticket))) return { status: 'waiting' } as const
    return { status: 'expired' } as const
  }
  if (!(await UserModel.exists({ telegramId: login.telegramId, reg: 'done' })))
    return { status: 'expired' } as const
  if (process.env.HUB_WEB_ADMINS_ONLY === 'true' && !(await getAdminAccess(login.telegramId))?.permissions.length)
    return { status: 'restricted' } as const
  const credential = random()
  await Session.create({
    digest: digest(credential),
    telegramId: login.telegramId,
    expiresAt: new Date(Date.now() + sessionSeconds * 1000),
  })
  return { status: 'ok', credential } as const
}
export async function browserSessionUsers(ids?: number[]) {
  return Session.distinct('telegramId', { ...(ids && { telegramId: { $in: ids } }), expiresAt: { $gt: new Date() } })
}

function cabinetActivity() {
  return [
    ...['sidebar', 'crmSidebar', 'shortcuts', 'crmShortcuts', 'completedLessons', 'favoritePacks']
      .map(field => ({ [field + '.0']: { $exists: true } })),
    { 'featureVotes.library': { $type: 'bool' as const } },
    { 'featureVotes.learning': { $type: 'bool' as const } },
    { 'featureVotes.forum': { $type: 'bool' as const } },
  ]
}

export async function webVisitConditions() {
  return [
    { firstWebVisitAt: { $type: 'date' as const } },
    { telegramId: { $in: await browserSessionUsers() } },
    ...cabinetActivity(),
  ]
}

export async function legacyWebVisits(missing: number[]) {
  // Older visits predate firstWebVisitAt. Only use evidence from authenticated cabinet actions.
  const [sessions, activity] = missing.length ? await Promise.all([
    browserSessionUsers(missing),
    UserModel.distinct('telegramId', {
      telegramId: { $in: missing },
      $or: cabinetActivity(),
    }),
  ]) : [[], []]
  return new Set([...sessions, ...activity])
}

export async function sessionOwner(credential: string) {
  const session = await Session.findOne({ digest: digest(credential), expiresAt: { $gt: new Date() } }).lean()
  return session?.telegramId
}
export async function revokeSession(credential: string) {
  await Session.deleteOne({ digest: digest(credential) })
}
