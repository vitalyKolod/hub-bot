import http from 'node:http'
import { webFlow, streamFile, workflowMedia, uploadedFile } from './workflows.js'
import { Api } from 'grammy'
import { auditLogService } from '../services/auditLog.service.js'
import { reviewAction, reviewQueue, syncPayment } from './review.js'
import { communityUrl } from '../config/community.js'
import { PRODUCTS } from '../config/products.js'
import { refreshProductPrices } from '../services/productPrice.service.js'
import { SUPPORT_GROUP_ID } from '../config/env.js'
import { UserModel } from '../models/User.js'
import { getTeamById, getUserTeams } from '../services/team.service.js'
import {
  returnPaymentToPending,
  returnAcceptedRenewalPaymentToPending,
  acceptPayment,
  getPayment,
  listPayments,
  rejectPayment,
} from '../services/payment.service.js'
import {
  createSupportTicketForUser,
  getSupportTicketWithMessages,
  listAllSupportTickets,
  listSupportTicketsForUser,
  saveSupportMessage,
} from '../services/support.service.js'
import {
  readTelegramInitData,
  TelegramWebAppAuthError,
  verifyTelegramWebAppInitData,
} from './auth/telegramWebAppAuth.js'
import { getAdminAccess, type AdminPermission } from '../services/adminAccess.service.js'
import { clientAction, purchases, WebError } from './client.js'
import { SUPPORT_CATEGORIES, SUPPORT_ISSUES, type SupportCategory } from '../services/supportContext.js'
import { closeSupportTicket, reopenSupportTicket } from '../services/support.service.js'
import { isTeamMember } from './auth/teamAccess.js'
import { methodNotAllowed, readJson, routePath, sendJson } from './http.js'
import {
  serializePayment,
  serializeSupportMessage,
  serializeSupportTicket,
  teamOverview,
  serializeUser,
} from './serializers.js'
import { deliverAcceptedPayment, deliverRejectedPayment } from '../adapters/telegram/paymentDelivery.js'

export type ApiServerOptions = {
  botToken: string
  port: number
  host?: string
  maxAuthAgeSeconds?: number
  allowDevAuth?: boolean
}

export function createApiServer(options: ApiServerOptions, telegram = new Api(options.botToken)) {
  auditLogService.setTelegramApi(telegram)
  return http.createServer(async (request, response) => {
    const startedAt = Date.now()
    const authScheme = request.headers.authorization?.split(/\s+/, 1)[0]?.toLowerCase() || 'none'
    response.once('finish', () => {
      console.info(
        `[API] ${request.method || 'UNKNOWN'} ${request.url || '/'} -> ${response.statusCode} ${Date.now() - startedAt}ms auth=${authScheme}`,
      )
    })
    try {
      const path = routePath(request)
      if (path === '/health') {
        if (request.method !== 'GET') return methodNotAllowed(response, ['GET'])
        return sendJson(response, 200, { status: 'ok' })
      }

      const devMatch =
        options.allowDevAuth && process.env.NODE_ENV !== 'production'
          ? request.headers.authorization?.match(/^dev\s+(\d+)$/i)
          : null
      const session = devMatch
        ? { user: { id: Number(devMatch[1]), first_name: 'Developer' }, authDate: new Date() }
        : verifyTelegramWebAppInitData(
            readTelegramInitData(request.headers.authorization),
            options.botToken,
            { maxAgeSeconds: options.maxAuthAgeSeconds },
          )
      const user = await UserModel.findOne({ telegramId: session.user.id })
      if (!user) {
        console.warn(
          `[API auth] Verified Telegram user ${session.user.id} is absent from HUB User collection`,
        )
        return sendJson(response, 403, {
          error: {
            code: 'HUB_USER_NOT_FOUND',
            message: 'Заверши регистрацию в Telegram и открой HUB заново.',
          },
        })
      }

      const uid = session.user.id
      const access = path.startsWith('/api/admin/') || path === '/api/me' ? await getAdminAccess(uid) : null
      const adminRequired = (permission?: AdminPermission) => {
        if (access && (!permission || access.permissions.includes(permission))) return true
        sendJson(response, 403, { error: { code: 'ADMIN_REQUIRED', message: 'Недостаточно прав' } })
        return false
      }
      if (path === '/api/workflow/media' && request.method === 'POST')
        return await streamFile(telegram, workflowMedia(uid, (await readJson(request)).token), response)
      if (path === '/api/workflow' && request.method === 'POST') {
        if (user.reg !== 'done') throw new WebError('Сначала заверши регистрацию в Telegram', 403)
        const result = await webFlow(
          telegram,
          { ...session.user, username: user.username || undefined },
          await readJson(request, 12_000_000),
        )
        return sendJson(response, 200, { data: result })
      }
      if (
        request.method === 'POST' &&
        (path === '/api/me' ||
          path === '/api/invite' ||
          path === '/api/teams' ||
          path.startsWith('/api/teams/'))
      ) {
        if (user.reg !== 'done') throw new WebError('Сначала заверши регистрацию в Telegram', 403)
        const body = await readJson(request)
        if (!body || typeof body !== 'object') throw new WebError('Проверь данные')
        return sendJson(response, 200, { data: await clientAction(path, uid, body, telegram) })
      }
      if (path === '/api/payments' && request.method === 'GET')
        return sendJson(response, 200, { data: await purchases(uid) })
      if (path === '/api/support/topics' && request.method === 'GET')
        return sendJson(response, 200, { data: { categories: SUPPORT_CATEGORIES, issues: SUPPORT_ISSUES } })
      const statusMatch = path.match(
        /^\/api\/(admin\/support|support\/conversations)\/([a-f0-9]{24})\/(close|reopen)$/i,
      )
      if (statusMatch && request.method === 'POST') {
        const admin = statusMatch[1] === 'admin/support'
        if (admin && !adminRequired('support.reply')) return
        if (
          !admin &&
          (statusMatch[3] !== 'close' || !(await getSupportTicketWithMessages(statusMatch[2], uid)))
        )
          throw new WebError('Обращение недоступно', 403)
        const ticket =
          statusMatch[3] === 'close'
            ? await closeSupportTicket(telegram, statusMatch[2], admin ? 'admin' : 'user')
            : await reopenSupportTicket(telegram, statusMatch[2], uid)
        if (!ticket) throw new WebError('Статус уже изменился', 409)
        return sendJson(response, 200, { data: serializeSupportTicket(ticket) })
      }
      if (path === '/api/admin/review') {
        if (!adminRequired() || !access) return
        if (request.method === 'GET') return sendJson(response, 200, { data: await reviewQueue(access) })
        if (request.method === 'POST')
          return sendJson(response, 200, {
            data: await reviewAction(telegram, access, await readJson(request)),
          })
      }
      const supportMatch = path.match(/^\/api\/support\/conversations\/([a-f\d]{24})$/i)
      const supportMessagesMatch = path.match(/^\/api\/support\/conversations\/([a-f\d]{24})\/messages$/i)
      const adminPaymentMatch = path.match(/^\/api\/admin\/payments\/([a-f\d]{24})$/i)
      const adminDecisionMatch = path.match(
        /^\/api\/admin\/payments\/([a-f\d]{24})\/(accept|reject|retry|undo)$/i,
      )
      const adminSupportMatch = path.match(/^\/api\/admin\/support\/([a-f\d]{24})$/i)
      const adminSupportMessagesMatch = path.match(/^\/api\/admin\/support\/([a-f\d]{24})\/messages$/i)
      const teamMatch = path.match(/^\/api\/teams\/([a-f\d]{24})$/i)

      if (path === '/api/support/conversations' && request.method === 'GET') {
        const tickets = await listSupportTicketsForUser(session.user.id)
        return sendJson(response, 200, {
          data: tickets.map((ticket) => ({ ...serializeSupportTicket(ticket), userId: ticket.userId })),
        })
      }
      if (path === '/api/support/conversations' && request.method === 'POST') {
        const body = await readJson(request)
        const category = body?.category as SupportCategory
        const subcategory = body?.subcategory
        if (
          category &&
          (!Object.hasOwn(SUPPORT_CATEGORIES, category) ||
            typeof subcategory !== 'string' ||
            !Object.hasOwn(SUPPORT_ISSUES[category], subcategory))
        )
          throw new WebError('Выбери тему обращения')
        const ticket = await createSupportTicketForUser(
          telegram,
          uid,
          { username: user.username || undefined },
          category ? { category, subcategory, source: 'support_menu' } : undefined,
        )
        return sendJson(response, 200, { data: serializeSupportTicket(ticket) })
      }
      if (supportMatch && request.method === 'GET') {
        const result = await getSupportTicketWithMessages(supportMatch[1], session.user.id)
        if (!result)
          return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Conversation not found' } })
        return sendJson(response, 200, {
          data: {
            ...serializeSupportTicket(result.ticket),
            messages: result.messages.map(serializeSupportMessage),
          },
        })
      }
      const attachment = path.match(
        /^\/api\/(admin\/support|support\/conversations)\/([a-f0-9]{24})\/files\/([a-f0-9]{24})\/(\d+)$/i,
      )
      if (attachment && request.method === 'GET') {
        const admin = attachment[1] === 'admin/support'
        if (admin && !adminRequired('support.view')) return
        const result = await getSupportTicketWithMessages(attachment[2], admin ? undefined : uid)
        const message = result?.messages.find((m) => m.id === attachment[3])
        return await streamFile(
          telegram,
          message?.attachments[Number(attachment[4])]?.telegramFileId,
          response,
        )
      }
      const conversation = adminSupportMessagesMatch || supportMessagesMatch
      if (conversation && request.method === 'POST') {
        const admin = !!adminSupportMessagesMatch
        if (admin && !adminRequired('support.reply')) return
        const result = await getSupportTicketWithMessages(conversation[1], admin ? undefined : uid)
        if (!result || result.ticket.status !== 'open')
          throw new WebError('Обращение недоступно или уже закрыто', 404)
        const body = await readJson(request, 12_000_000)
        const text = typeof body?.text === 'string' ? body.text.trim() : ''
        if ((!text && !body?.file) || text.length > (body?.file ? 1000 : 4000))
          throw new WebError('Проверь длину сообщения')
        const options = { message_thread_id: result.ticket.threadId }
        const sent = body.file
          ? await telegram.sendDocument(SUPPORT_GROUP_ID, uploadedFile(body.file), {
              ...options,
              caption: text,
            })
          : await telegram.sendMessage(SUPPORT_GROUP_ID, admin ? '🌐 ' + text : text, options)
        const delivered = admin
          ? await telegram.copyMessage(result.ticket.userId, SUPPORT_GROUP_ID, sent.message_id)
          : sent
        const file = 'document' in sent ? sent.document : undefined
        const message = await saveSupportMessage({
          ticketId: result.ticket.id,
          senderType: admin ? 'admin' : 'user',
          senderId: uid,
          text,
          source: 'web',
          attachments: file
            ? [
                {
                  type: 'document',
                  telegramFileId: file.file_id,
                  fileName: file.file_name,
                  mimeType: file.mime_type,
                },
              ]
            : [],
          telegramDestinationMessageId: delivered.message_id,
        })
        return sendJson(response, 201, { data: serializeSupportMessage(message) })
      }
      const receipt = path.match(/^\/api\/admin\/payments\/([a-f0-9]{24})\/receipt$/i)
      if (receipt && request.method === 'GET') {
        if (!adminRequired('payments.view')) return
        return await streamFile(telegram, (await getPayment(receipt[1]))?.receipt?.telegramFileId, response)
      }

      if (path === '/api/admin/payments' && request.method === 'GET') {
        if (!adminRequired('payments.view')) return
        const payments = await listPayments()
        return sendJson(response, 200, { data: payments.map(serializePayment) })
      }
      if (adminPaymentMatch && request.method === 'GET') {
        if (!adminRequired('payments.view')) return
        const payment = await getPayment(adminPaymentMatch[1])
        if (!payment)
          return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Payment not found' } })
        return sendJson(response, 200, { data: serializePayment(payment) })
      }
      if (adminDecisionMatch && request.method === 'POST') {
        if (!adminRequired('payments.manage')) return
        const [, id, decision] = adminDecisionMatch
        const body = await readJson(request)
        const reason = typeof body?.reason === 'string' ? body.reason.trim() : ''
        if (decision === 'reject' && (!reason || reason.length > 500))
          throw new WebError('Укажи причину отклонения, до 500 символов')
        const result =
          decision === 'accept'
            ? await acceptPayment(id, uid)
            : decision === 'retry'
              ? await returnPaymentToPending(id, uid)
              : decision === 'undo'
                ? await returnAcceptedRenewalPaymentToPending(id, uid)
                : await rejectPayment(id, uid, reason)
        if (!result.applied) throw new WebError('Статус платежа уже изменился', 409)
        await syncPayment(telegram, result.payment)
        try {
          if (decision === 'accept') await deliverAcceptedPayment(telegram, result)
          if (decision === 'reject') await deliverRejectedPayment(telegram, result)
        } catch {
          throw new WebError('Статус изменён, но уведомление не доставлено. Проверь платёж.', 502)
        }
        return sendJson(response, 200, { data: serializePayment(result.payment), applied: result.applied })
      }
      if (path === '/api/admin/support' && request.method === 'GET') {
        if (!adminRequired('support.view')) return
        const tickets = await listAllSupportTickets()
        return sendJson(response, 200, {
          data: tickets.map((ticket) => ({ ...serializeSupportTicket(ticket), userId: ticket.userId })),
        })
      }
      if (adminSupportMatch && request.method === 'GET') {
        if (!adminRequired('support.view')) return
        const result = await getSupportTicketWithMessages(adminSupportMatch[1])
        if (!result)
          return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Conversation not found' } })
        return sendJson(response, 200, {
          data: {
            ...serializeSupportTicket(result.ticket),
            messages: result.messages.map(serializeSupportMessage),
          },
        })
      }
      if (request.method !== 'GET') return methodNotAllowed(response, ['GET'])

      if (path === '/api/me') {
        return sendJson(response, 200, {
          data: {
            ...serializeUser(user),
            communityUrl,
            permissions: access?.permissions || [],
            pendingInviteCode: user.pendingInviteCode,
            avatarUrl: session.user.photo_url || null,
          },
        })
      }
      if (path === '/api/teams') {
        const teams = await getUserTeams(session.user.id)
        const memberIds = [
          ...new Set(teams.flatMap((team) => team.members.map((member: any) => member.telegramId))),
        ]
        const users = await UserModel.find({ telegramId: { $in: memberIds } })
          .select('telegramId username fio city church')
          .lean()
        const profiles = new Map(users.map((profile) => [profile.telegramId, profile]))
        return sendJson(response, 200, {
          data: await Promise.all(
            teams
              .filter((t) => t.ownerId === uid || isTeamMember(t, uid))
              .map((team) => teamOverview(team, uid, profiles)),
          ),
        })
      }
      if (teamMatch) {
        const team = await getTeamById(teamMatch[1])
        if (!team || !isTeamMember(team, session.user.id)) {
          return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Team not found' } })
        }
        const memberIds = team.members.map((member: any) => member.telegramId)
        const users = await UserModel.find({ telegramId: { $in: memberIds } })
          .select('telegramId username fio city church')
          .lean()
        const profiles = new Map(users.map((profile) => [profile.telegramId, profile]))
        return sendJson(response, 200, { data: await teamOverview(team, uid, profiles) })
      }
      if (path === '/api/products') {
        await refreshProductPrices()
        const teams = await getUserTeams(session.user.id)
        const statuses = new Map<string, any>()
        for (const team of teams) {
          for (const [productId, subscription] of team.subscriptions.entries()) {
            if (
              isTeamMember(team, uid) &&
              subscription.status === 'active' &&
              subscription.expiresAt &&
              subscription.expiresAt.getTime() > Date.now()
            )
              statuses.set(productId, subscription)
          }
        }
        return sendJson(response, 200, {
          data: Object.values(PRODUCTS)
            .filter((product) => product.id !== 'add_member')
            .map((product) => ({
              id: product.id,
              name: product.name,
              description: product.description,
              cover: product.cover,
              priceRub: product.priceRub,
              priceUsd: product.priceUsd,
              cartable: product.cartable,
              active: statuses.has(product.id),
            })),
        })
      }
      if (path === '/api/admin/session') {
        if (!adminRequired()) return
        return sendJson(response, 200, { data: { user: serializeUser(user), isAdmin: true } })
      }

      return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Not found' } })
    } catch (error) {
      if (error instanceof WebError)
        return sendJson(response, error.status, { error: { code: 'ACTION_FAILED', message: error.message } })
      if (
        error instanceof SyntaxError ||
        (error instanceof Error && error.message === 'Request body is too large')
      )
        return sendJson(response, 400, { error: { message: 'Проверь формат и размер данных' } })
      if (error instanceof TelegramWebAppAuthError) {
        console.warn(`[API auth] ${request.method || 'UNKNOWN'} ${request.url || '/'}: ${error.message}`)
        return sendJson(response, 401, { error: { code: 'UNAUTHORIZED', message: error.message } })
      }
      console.error('API request failed:', error instanceof Error ? error.name : 'Unknown error')
      return sendJson(response, 500, {
        error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      })
    }
  })
}

export function startApiServer(options: ApiServerOptions) {
  const server = createApiServer(options)
  server.listen(options.port, options.host || '0.0.0.0', () => {
    console.log(`HUB API listening on ${options.host || '0.0.0.0'}:${options.port}`)
  })
  return server
}
