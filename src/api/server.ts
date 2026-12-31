import { cryptoQuote } from '../services/cryptoQuote.js'
import { paymentMethods, saveMethod, MethodError } from '../services/paymentMethods.js'
import { descriptions, documentText, presenterRates, saveCopy, saveRate } from './catalogSettings.js'
import { readGuides, saveGuide } from './guides.js'
import { canContact, resolveContact } from '../services/telegramContact.js'
import { pushKey, registerDevice } from '../services/webPush.js'
import { analyzeLesson } from './lessonAnalysis.js'
import { changeTutorial, tutorialCatalog, tutorialMedia, uploadTutorial } from './tutorials.js'
import { libraryVisible } from '../services/libraryGroups.js'
import { libraryRoutes } from './library.js'
import { crmPaths, parseSidebar } from './sidebar.js'
import { paymentPage, ticketPage } from './listPages.js'
import { supportUploads } from './supportUploads.js'
import { browserRoutes, browserUser } from './auth/browser.js'
import { overview, directory, paymentRows, peopleMap, supportContext, supportHistory } from './crm.js'
import { analytics, reportDetails } from './analytics.js'
import { audienceOptions } from './audience.js'
import { newsFeed, changeNews, dismissNotice, markSeen, inbox, publication, publish } from './notifications.js'
import { getProduct } from '../config/products.js'
import http from 'node:http'
import https from 'node:https'
import { checkBotEnvironment, webFlow, streamFile, workflowMedia, uploadedFile } from './workflows.js'
import { Api } from 'grammy'
import { auditLogService, recordOperationalEvent } from '../services/auditLog.service.js'
import { reviewAction, reviewQueue, syncPayment } from './review.js'
import { communityUrl } from '../config/community.js'
import { PRODUCTS } from '../config/products.js'
import { refreshProductPrices } from '../services/productPrice.service.js'
import { SUPPORT_GROUP_ID } from '../config/env.js'
import { SupportTicketModel } from '../models/SupportTicket.js'
import { SupportMessageModel } from '../models/SupportMessage.js'
import { UserModel } from '../models/User.js'
import { generateTeamNameForUser, getTeamById, getUserTeams } from '../services/team.service.js'
import {
  returnPaymentToPending,
  returnAcceptedRenewalPaymentToPending,
  acceptPayment,
  getPayment,
  rejectPayment,
} from '../services/payment.service.js'
import {
  createSupportTicketForUser,
  getSupportTicketWithMessages,
  listAllSupportTickets,
  listSupportTicketsForUser,
  saveSupportMessage,
  supportPayload,
  replyParameters,
  ensureUserReplyTarget,
} from '../services/support.service.js'
import {
  readTelegramInitData,
  TelegramWebAppAuthError,
  verifyTelegramWebAppInitData,
} from './auth/telegramWebAppAuth.js'
import { canReadLogs, developerId, describeRole, roleGuide, getAdminAccess, type AdminPermission } from '../services/adminAccess.service.js'
import { clientAction, purchases, requireTeam, WebError } from './client.js'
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
  tls?: { key: Buffer; cert: Buffer }
}

async function unreadByTicket(tickets: Awaited<ReturnType<typeof listAllSupportTickets>>, admin: boolean) {
  const ids = tickets.filter(t => t.status === 'open').map(t => t._id)
  const counts = ids.length ? await SupportMessageModel.aggregate<{ _id: unknown; count: number }>([
    { $match: { ticketId: { $in: ids }, senderType: admin ? 'user' : 'admin', readAt: null } },
    { $group: { _id: '$ticketId', count: { $sum: 1 } } },
  ]) : []
  return new Map(counts.map(row => [String(row._id), row.count]))
}

export function createApiServer(options: ApiServerOptions, telegram = new Api(options.botToken)) {
  auditLogService.setTelegramApi(telegram)
  const auth = browserRoutes(telegram)
  // The bot may change catalogue prices while the cabinet stays open.
  let priceSync: Promise<void> | undefined
  let pricesUpdatedAt = 0
  async function syncTeamPrices() {
    if (Date.now() - pricesUpdatedAt < 10000) return
    priceSync ??= refreshProductPrices()
      .then(() => { pricesUpdatedAt = Date.now() })
      .finally(() => { priceSync = undefined })
    await priceSync
  }
  const uploads = supportUploads()
  const videos = supportUploads(19 * 1024 * 1024, true)
  const typing = new Map<string, number>()
  const library = libraryRoutes(telegram)
  const handler: http.RequestListener = async (request, response) => {
    const startedAt = Date.now()
    const authScheme = request.headers.authorization?.split(/\s+/, 1)[0]?.toLowerCase() || 'none'
    response.once('finish', () => {
      console.info(
        `[API] ${request.method || 'UNKNOWN'} ${request.url?.split('?')[0] || '/'} -> ${response.statusCode} ${Date.now() - startedAt}ms auth=${authScheme}`,
      )
    })
    try {
      const path = routePath(request)
      if (path === '/health') {
        if (request.method !== 'GET') return methodNotAllowed(response, ['GET'])
        const revision = import.meta.url.match(/\/hub-api-releases\/([a-f0-9]{40})\//)?.[1]
        if (revision) response.setHeader('X-Hub-Revision', revision)
        return sendJson(response, 200, { status: 'ok' })
      }

      const document = path.match(/^\/api\/documents\/(about|privacy)$/)
      if (document && request.method === 'GET')
        return sendJson(response, 200, { data: await documentText(document[1]) })

      if (path.startsWith('/api/auth/')) return await auth(path, request, response)
      const browser = request.headers.authorization === 'HubBrowser'
      const devMatch =
        options.allowDevAuth && process.env.NODE_ENV !== 'production'
          ? request.headers.authorization?.match(/^dev\s+(\d+)$/i)
          : null
      const session = browser
        ? await browserUser(request)
        : devMatch
          ? { user: { id: Number(devMatch[1]), first_name: 'Developer' }, authDate: new Date() }
          : verifyTelegramWebAppInitData(
              readTelegramInitData(request.headers.authorization),
              options.botToken,
              { maxAgeSeconds: options.maxAuthAgeSeconds },
            )
      const uid = session.user.id
      const restricted = process.env.HUB_WEB_ADMINS_ONLY === 'true'
      const needsAccess = restricted || path.startsWith('/api/admin/') || path === '/api/me'
      const profile = path === '/api/me' || path === '/api/admin/session'
      const [user, access, visible] = await Promise.all([
        UserModel.findOne({ telegramId: uid }, profile ? undefined :
          path === '/api/library' ? 'reg favoritePacks recentPacks' :
          path.includes('/library') ? 'reg favoritePacks' : path.includes('/tutorials') ? 'reg completedLessons' : 'reg username'),
        needsAccess ? getAdminAccess(uid) : null,
        path === '/api/me' ? libraryVisible() : undefined,
      ])
      if (!user || user.reg !== 'done') {
        return sendJson(response, browser ? 401 : 403, {
          error: {
            code: 'HUB_REGISTRATION_REQUIRED',
            message: 'Заверши регистрацию в Telegram и открой ХАБ заново.',
            botUrl: browser ? undefined : 'https://t.me/' + (await telegram.getMe()).username + '?start=hub',
          },
        })
      }

      if (restricted && !access?.permissions.length)
        throw new WebError('Веб-версия пока доступна только администраторам.', 403)
      const adminRequired = (permission?: AdminPermission) => {
        if (access?.permissions.length && (!permission || access.permissions.includes(permission))) return true
        sendJson(response, 403, { error: { code: 'ADMIN_REQUIRED', message: 'Недостаточно прав' } })
        return false
      }
      if (path === '/api/admin/payment-methods') {
        if (!access?.active || access.role !== 'superadmin') throw new WebError('Недостаточно прав', 403)
        if (request.method === 'GET' || request.method === 'POST') {
          checkBotEnvironment()
          try {
            const settings = request.method === 'GET' ? await paymentMethods() : await saveMethod(await readJson(request, 110_000) ?? {}, uid)
            return sendJson(response, 200, { data: { revision: settings.revision, items: settings.items } })
          } catch (error) {
            if (error instanceof MethodError) throw new WebError(error.message)
            throw error
          }
        }
      }
      const copy = path.match(/^\/api\/admin\/copy\/([a-z0-9_]+)$/)
      if (copy && request.method === 'POST') {
        if (['about', 'privacy'].includes(copy[1])) {
          if (!access?.active || access.role !== 'superadmin') throw new WebError('Недостаточно прав', 403)
        } else if (!adminRequired('subscriptions.edit')) return
        return sendJson(response, 200, { data: await saveCopy(copy[1], (await readJson(request, 500000))?.text, uid) })
      }
      if (path === '/api/admin/presenter-rates') {
        if (!adminRequired('subscriptions.view')) return
        if (request.method === 'GET') return sendJson(response, 200, { data: await presenterRates() })
        if (request.method !== 'POST') return methodNotAllowed(response, ['GET', 'POST'])
        if (!adminRequired('streams.edit')) return
        return sendJson(response, 200, { data: await saveRate(await readJson(request)) })
      }
      const guide = path.match(/^\/api\/guides(?:\/([a-z0-9-]{1,64}))?$/)
      if (guide && request.method === 'GET')
        return sendJson(response, 200, { data: await readGuides(guide[1]) })
      const editGuide = path.match(/^\/api\/admin\/guides\/([a-z0-9-]{1,64})$/)
      if (editGuide && request.method === 'POST') {
        if (!adminRequired('broadcasts.send')) return
        return sendJson(response, 200, { data: await saveGuide(editGuide[1], await readJson(request, 4_000_000)) })
      }
      const params = new URL(request.url!, 'http://localhost').searchParams
      const contact = path.match(/^\/api\/telegram\/([1-9]\d{0,15})$/)
      if (contact && request.method === 'GET') {
        const target = Number(contact[1])
        if (!await canContact(uid, target, params.get('ticket'))) throw new WebError('Контакт недоступен', 403)
        const result = await resolveContact(telegram, target).catch(() => {
          throw new WebError('Telegram не отвечает. Попробуй ещё раз.', 503)
        })
        return sendJson(response, 200, { data: result })
      }
      if (path === '/api/push' && request.method === 'GET')
        return sendJson(response, 200, { data: { publicKey: pushKey || null } })
      if (path === '/api/push' && request.method === 'POST') {
        if (!await registerDevice(uid, await readJson(request))) throw new WebError('Не удалось подключить устройство')
        return sendJson(response, 200, { data: { ok: true } })
      }
      if (path === '/api/tutorials/progress' && request.method === 'POST') {
        const body = await readJson(request)
        if (typeof body?.id !== 'string' || !/^[a-f0-9]{24}$/.test(body.id) || typeof body.completed !== 'boolean')
          throw new WebError('Проверь данные урока')
        await tutorialMedia(body.id, false)
        const change = { completedLessons: body.id }
        await UserModel.updateOne({ telegramId: uid }, body.completed ? { $addToSet: change } : { $pull: change })
        return sendJson(response, 200, { data: { ok: true } })
      }
      const tutorials = path.match(/^\/api\/(admin\/)?tutorials(?:\/([a-f0-9]{24})\/media)?$/)
      if (tutorials && request.method === 'GET') {
        const admin = !!tutorials[1]
        if (admin && !adminRequired('tutorials.view')) return
        if (tutorials[2]) return await streamFile(telegram, await tutorialMedia(tutorials[2], admin), response)
        return sendJson(response, 200, { data: await tutorialCatalog(admin, admin ? [] : user.completedLessons ?? []) })
      }
      if (path === '/api/admin/tutorials/analyze' && request.method === 'POST') {
        if (!adminRequired('tutorials.edit')) return
        const { file } = await readJson(request)
        if (!file) throw new WebError('Выбери видео')
        const bytes = await videos.take(uid, file, true).toRaw()
        if (!(bytes instanceof Uint8Array)) throw new WebError('Проверь видео')
        return sendJson(response, 200, { data: await analyzeLesson(Buffer.from(bytes)) })
      }
      if (path === '/api/admin/tutorials/change' && request.method === 'POST') {
        if (!adminRequired('tutorials.edit')) return
        return sendJson(response, 200, { data: await changeTutorial(await readJson(request)) })
      }
      const videoPart = path.match(/^\/api\/admin\/tutorials\/uploads\/([a-f0-9-]{36})\/([0-6])$/i)
      if (request.method === 'POST' && (videoPart || path === '/api/admin/tutorials')) {
        if (!adminRequired('tutorials.edit')) return
        if (videoPart) {
          await videos.receive(uid, videoPart[1], Number(videoPart[2]), request)
          return sendJson(response, 200, { data: { ok: true } })
        }
        return sendJson(response, 200, { data: await uploadTutorial(telegram, uid, videos, await readJson(request)) })
      }
      if (/^\/api\/(admin\/)?library(\/|$)/.test(path)) {
        if (path.startsWith('/api/admin/') && !adminRequired('library.manage')) return
        return await library(request, response, path, uid, user.favoritePacks ?? [], user.recentPacks ?? [])
      }
      const upload = path.match(/^\/api\/support\/uploads\/([a-f0-9-]{36})\/([012])$/i)
      if (upload && request.method === 'POST') {
        await uploads.receive(uid, upload[1], Number(upload[2]), request)
        return sendJson(response, 201, { data: { ok: true } })
      }
      const avatar = path.match(/^\/api\/admin\/users\/([1-9]\d{0,15})\/avatar$/)
      const memberPhoto = path.match(/^\/api\/teams\/([a-f0-9]{24})\/members\/([1-9]\d{0,15})\/avatar$/i)
      const chatPhoto = path.match(/^\/api\/(admin\/support|support\/conversations)\/([a-f0-9]{24})\/avatars\/([1-9]\d{0,15})$/i)
      const developerPhoto = path === '/api/developer/avatar'
      if ((path === '/api/me/avatar' || developerPhoto || avatar || memberPhoto || chatPhoto) && request.method === 'GET') {
        if (avatar && !adminRequired('users.view')) return
        const target = developerPhoto ? developerId : Number(avatar?.[1] || memberPhoto?.[2] || chatPhoto?.[3] || uid)
        if (memberPhoto) {
          const team = await requireTeam(memberPhoto[1], uid)
          if (!Number.isSafeInteger(target) || (team.ownerId !== target && !isTeamMember(team, target)))
            throw new WebError('Участник недоступен', 404)
        }
        if (chatPhoto) {
          const admin = chatPhoto[1] === 'admin/support'
          if (admin && !adminRequired('support.view')) return
          const ticket = await SupportTicketModel.findOne({ _id: chatPhoto[2], ...(admin ? {} : { userId: uid }) })
          if (!ticket || !Number.isSafeInteger(target) || (target !== ticket.userId &&
              !(await SupportMessageModel.exists({ ticketId: ticket._id, senderId: target, senderType: 'admin' }))))
            throw new WebError('Участник недоступен', 404)
        }
        if (avatar && (!Number.isSafeInteger(target) || !(await UserModel.exists({ telegramId: target }))))
          throw new WebError('Пользователь не найден', 404)
        const { photos } = await telegram.getUserProfilePhotos(target, { limit: 1 })
        let photo: string | undefined = photos[0]?.[0]?.file_id
        if (!photo) {
          const chat = await telegram.getChat(target)
          if (chat.type === 'private') photo = chat.photo?.small_file_id
        }
        if (!photo) {
          response.writeHead(204, { 'cache-control': 'private, no-store' })
          return response.end()
        }
        return await streamFile(telegram, photo, response, 'avatar')
      }
      const adminFeed = path.startsWith('/api/admin/')
      const feedPath = adminFeed ? '/api/admin/inbox' : '/api/inbox'
      if (path === feedPath && request.method === 'GET') {
        if (adminFeed && !adminRequired()) return
        return sendJson(response, 200, { data: await inbox(uid, access, adminFeed) })
      }
      if (path === feedPath + '/read' && request.method === 'POST') {
        if (adminFeed && !adminRequired()) return
        const body = await readJson(request)
        if (body?.dismiss !== undefined)
          return sendJson(response, 200, { data: await dismissNotice(uid, body.dismiss, adminFeed) })
        return sendJson(response, 200, { data: await markSeen(uid, body?.at, adminFeed, body?.section === 'support') })
      }
      if (path === '/api/news' && request.method === 'GET') {
        const offset = Number(params.get('offset'))
        if (!Number.isSafeInteger(offset) || offset < 0) throw new WebError('Проверь номер страницы')
        return sendJson(response, 200, { data: await newsFeed(params.get('limit') === '1' ? 1 : 12, offset) })
      }
      const edit = path.match(/^\/api\/admin\/news\/([a-f0-9]{24})$/)
      if (edit && request.method === 'POST') {
        if (!adminRequired('broadcasts.send')) return
        return sendJson(response, 200, { data: await changeNews(uid, edit[1], await readJson(request, 4_000_000)) })
      }
      if (path === '/api/admin/audience' && request.method === 'GET') {
        if (!adminRequired('broadcasts.send')) return
        return sendJson(response, 200, { data: await audienceOptions() })
      }
      const news = path.match(/^\/api\/announcements\/([a-f0-9]{24})$/)
      if (news && request.method === 'GET')
        return sendJson(response, 200, { data: await publication(news[1], uid) })
      if (path === '/api/admin/announcements' && request.method === 'POST') {
        if (!adminRequired('broadcasts.send')) return
        return sendJson(response, 201, { data: await publish(uid, await readJson(request, 4_000_000), telegram) })
      }
      if ((path === '/api/admin/analytics' || path === '/api/admin/analytics/details') && request.method === 'GET') {
        if (!adminRequired('overview.view') || !access) return
        const report = path.endsWith('/details') ? reportDetails : analytics
        return sendJson(response, 200, { data: await report(access, params) })
      }
      if ((path === '/api/admin/overview' || path === '/api/admin/directory') && request.method === 'GET') {
        if (!adminRequired(path.endsWith('overview') ? 'overview.view' : undefined) || !access) return
        return sendJson(response, 200, {
          data: path.endsWith('overview') ? await overview(access, params.has('summary')) : await directory(access, params),
        })
      }
      if (path === '/api/workflow/media' && request.method === 'POST')
        return await streamFile(telegram, workflowMedia(uid, (await readJson(request)).token), response)
      if (path === '/api/workflow' && request.method === 'POST') {
        const result = await webFlow(
          telegram,
          { ...session.user, username: user.username || undefined },
          await readJson(request, 12_000_000),
        )
        return sendJson(response, 200, { data: result })
      }
      if (
        request.method === 'POST' &&
        (path === '/api/me' || path === '/api/me/shortcuts' || path === '/api/me/vote' ||
          path === '/api/invite' ||
          path === '/api/teams' ||
          path.startsWith('/api/teams/'))
      ) {
        const body = await readJson(request)
        if (!body || typeof body !== 'object') throw new WebError('Проверь данные')
        return sendJson(response, 200, { data: await clientAction(path, uid, body, telegram) })
      }
      if (request.method === 'GET' && params.has('page')) {
        const admin = path.startsWith('/api/admin/')
        if (path === '/api/payments' || path === '/api/admin/payments') {
          if (admin && !adminRequired('payments.view')) return
          return sendJson(response, 200, { data: await paymentPage(params, uid, admin ? access! : undefined) })
        }
        if (path === '/api/support/conversations' || path === '/api/admin/support') {
          if (admin && !adminRequired('support.view')) return
          const { tickets, ...page } = await ticketPage(params, uid, admin ? access! : undefined)
          const [unread, users] = await Promise.all([
            unreadByTicket(tickets, admin),
            admin ? peopleMap(tickets.map(t => t.userId)) : null,
          ])
          return sendJson(response, 200, { data: {
            ...page,
            items: tickets.map(t => ({
              ...serializeSupportTicket(t), userId: t.userId, person: users?.get(t.userId), unread: unread.get(t.id) || 0,
            })),
          } })
        }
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
        if (admin) {
          const closeOnly = statusMatch[3] === 'close' && access?.permissions.includes('support.close')
          if (!adminRequired(closeOnly ? 'support.close' : 'support.manage')) return
        }
        if (!admin && !(await SupportTicketModel.exists({ _id: statusMatch[2], userId: uid })))
          throw new WebError('Обращение недоступно', 403)
        const ticket =
          statusMatch[3] === 'close'
            ? await closeSupportTicket(telegram, statusMatch[2], admin ? 'admin' : 'user')
            : await reopenSupportTicket(telegram, statusMatch[2], uid, admin ? 'admin' : 'user')
                .catch(error => {
                  if (error?.code === 11000) throw new WebError('Сначала заверши текущее обращение', 409)
                  throw error
                })
        if (!ticket) throw new WebError('Статус уже изменился', 409)
        await recordOperationalEvent({
          type: statusMatch[3] === 'close' ? 'support.closed' : 'support.reopened',
          actorType: admin ? 'admin' : 'user', actorTelegramId: uid, targetUserId: ticket.userId,
          metadata: { ticketId: statusMatch[2], source: 'web' }, notify: false,
        })
        return sendJson(response, 200, { data: serializeSupportTicket(ticket) })
      }
      if ((path === '/api/admin/sidebar' || path === '/api/me/sidebar') && request.method === 'POST') {
        const admin = path === '/api/admin/sidebar'
        if (admin && !adminRequired()) return
        const rows = parseSidebar((await readJson(request))?.rows, admin, access)
        const result = await UserModel.updateOne({ telegramId: uid }, {
          $set: admin ? { crmSidebar: rows } : { sidebar: rows },
        })
        if (!result.matchedCount) throw new WebError('Пользователь не найден', 404)
        return sendJson(response, 200, { data: { ok: true } })
      }
      if (path === '/api/admin/shortcuts' && request.method === 'POST') {
        if (!adminRequired() || !access) return
        const items = (await readJson(request))?.shortcuts
        const allowed = new Set(crmPaths(access).filter(path => path !== '/admin'))
        if (!Array.isArray(items) || items.length > 3 || new Set(items).size !== items.length ||
          !items.every(item => typeof item === 'string' && allowed.has(item)))
          throw new WebError('Выбери до трёх доступных разделов CRM')
        const result = await UserModel.updateOne({ telegramId: uid }, { $set: { crmShortcuts: items } })
        if (!result.matchedCount) throw new WebError('Пользователь не найден', 404)
        return sendJson(response, 200, { data: { ok: true } })
      }
      if (path === '/api/admin/review') {
        if (!adminRequired('review.manage') || !access) return
        if (request.method === 'GET') {
          const result = await reviewQueue(access, params)
          return sendJson(response, 200, { data: params.has('page') ? result : result.items })
        }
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
        const unread = await unreadByTicket(tickets, false)
        return sendJson(response, 200, {
          data: tickets.map((ticket) => ({ ...serializeSupportTicket(ticket), unread: unread.get(ticket.id) || 0, userId: ticket.userId })),
        })
      }
      if (path === '/api/support/conversations' && request.method === 'POST') {
        const body = await readJson(request)
        const category = body?.category as SupportCategory
        const subcategory = body?.subcategory
        if (
          (category != null &&
            (typeof category !== 'string' ||
              !Object.hasOwn(SUPPORT_CATEGORIES, category) ||
              typeof subcategory !== 'string' ||
              (category === 'other'
                ? subcategory !== 'other'
                : !Object.hasOwn(SUPPORT_ISSUES[category], subcategory)))) ||
          (body?.product != null && (typeof body.product !== 'string' || !getProduct(body.product)))
        )
          throw new WebError('Выбери тему обращения')
        const ticket = await createSupportTicketForUser(
          telegram,
          uid,
          { username: user.username || undefined },
          category
            ? {
                category,
                subcategory,
                source: 'support_menu',
                productIds: body.product ? [body.product] : undefined,
              }
            : undefined,
        )
        return sendJson(response, 200, { data: serializeSupportTicket(ticket) })
      }
      if (supportMatch && request.method === 'GET') {
        const result = await getSupportTicketWithMessages(supportMatch[1], session.user.id, params)
        if (!result)
          return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Conversation not found' } })
        return sendJson(response, 200, {
          data: {
            ...serializeSupportTicket(result.ticket),
            ...result.window,
            typing: (typing.get(supportMatch[1] + 'admin') ?? 0) > Date.now(),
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
        const ticketId = attachment[2]
        if (!(await SupportTicketModel.exists({ _id: ticketId, ...(admin ? {} : { userId: uid }) })))
          throw new WebError('Обращение недоступно', 404)
        const message = await SupportMessageModel.findOne({ ticketId, _id: attachment[3] }).select('attachments').lean()
        return await streamFile(
          telegram,
          message?.attachments[Number(attachment[4])]?.telegramFileId,
          response,
        )
      }
      const readMatch = path.match(/^\/api\/(admin\/support|support\/conversations)\/([a-f0-9]{24})\/read$/i)
      if (readMatch && request.method === 'POST') {
        const admin = readMatch[1] === 'admin/support'
        if (admin && !adminRequired('support.view')) return
        const ticketId = readMatch[2]
        if (!(await SupportTicketModel.exists({ _id: ticketId, ...(admin ? {} : { userId: uid }) })))
          throw new WebError('Обращение недоступно', 404)
        const ids = (await readJson(request))?.ids
        if (
          !Array.isArray(ids) ||
          ids.length > 100 ||
          !ids.every((id) => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id))
        )
          throw new WebError('Проверь сообщения')
        await SupportMessageModel.updateMany(
          { ticketId, _id: { $in: ids }, senderType: admin ? 'user' : 'admin', readAt: null },
          { $set: { readAt: new Date() } },
        )
        return sendJson(response, 200, { data: { ok: true } })
      }
      const activity = path.match(/^\/api\/(admin\/support|support\/conversations)\/([a-f0-9]{24})\/(typing|reaction)$/)
      if (activity && request.method === 'POST') {
        const admin = activity[1] === 'admin/support'
        if (admin && !adminRequired('support.reply')) return
        const side = admin ? 'admin' : 'user'
        const ticketId = activity[2]
        if (!await SupportTicketModel.exists({ _id: ticketId, status: 'open', ...(admin ? {} : { userId: uid }) }))
          throw new WebError('Обращение недоступно', 404)
        const body = await readJson(request)
        if (activity[3] === 'typing') {
          const key = ticketId + side
          if (body?.typing === true) {
            const until = Date.now() + 5000
            typing.set(key, until)
            setTimeout(() => { if (typing.get(key) === until) typing.delete(key) }, 5000).unref()
          } else typing.delete(key)
        } else {
          if (typeof body?.id !== 'string' || !/^[a-f0-9]{24}$/.test(body.id) ||
              !['', '👍', '❤️', '😂', '🙏', '🔥', '😢'].includes(body.emoji))
            throw new WebError('Проверь реакцию')
          const result = await SupportMessageModel.updateOne(
            { _id: body.id, ticketId, senderType: { $ne: 'system' } },
            { $set: { ['reactions.' + side]: body.emoji } })
          if (!result.matchedCount) throw new WebError('Сообщение не найдено', 404)
        }
        return sendJson(response, 200, { data: { ok: true } })
      }
      const conversation = adminSupportMessagesMatch || supportMessagesMatch
      if (conversation && request.method === 'POST') {
        const admin = !!adminSupportMessagesMatch
        if (admin && !adminRequired('support.reply')) return
        const ticket = await SupportTicketModel.findOne({
          _id: conversation[1], status: 'open', ...(admin ? {} : { userId: uid }),
        })
        if (!ticket)
          throw new WebError('Обращение недоступно или уже закрыто', 404)
        const body = await readJson(request, 12_000_000)
        const text = typeof body?.text === 'string' ? body.text.trim() : ''
        if ((!text && !body?.file) || text.length > (body?.file ? 1000 : 4000))
          throw new WebError('Проверь длину сообщения')
        const parent = typeof body.replyTo === 'string' && /^[a-f0-9]{24}$/i.test(body.replyTo)
          ? await SupportMessageModel.findOne({ ticketId: ticket._id, _id: body.replyTo }) || undefined
          : undefined
        if (body.replyTo && !parent) throw new WebError('Сообщение не из этого диалога')
        const options = { message_thread_id: ticket.threadId, ...replyParameters(parent, 'admin') }
        const file = body.file?.upload ? uploads.take(uid, body.file) : body.file ? uploadedFile(body.file) : null
        const mime = String(body.file?.mime || '').split(';')[0].trim().toLowerCase()
        const mediaOptions = { ...options, caption: text }
        const sent = !file
          ? await telegram.sendMessage(SUPPORT_GROUP_ID, admin ? '🌐 ' + text : text, options)
          : ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(mime)
            ? await telegram.sendPhoto(SUPPORT_GROUP_ID, file, mediaOptions)
            : mime === 'video/mp4'
              ? await telegram.sendVideo(SUPPORT_GROUP_ID, file, mediaOptions)
              : ['audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/x-m4a'].includes(mime)
                ? await telegram.sendVoice(SUPPORT_GROUP_ID, file, mediaOptions)
                : await telegram.sendDocument(SUPPORT_GROUP_ID, file, mediaOptions)
        const delivered = admin
          ? await telegram.copyMessage(
              ticket.userId,
              SUPPORT_GROUP_ID,
              sent.message_id,
              replyParameters(await ensureUserReplyTarget(telegram, ticket.userId, parent), 'user'),
            )
          : sent

        const message = await saveSupportMessage({
          ticketId: ticket.id,
          senderType: admin ? 'admin' : 'user',
          senderId: uid,
          text,
          source: 'web',
          attachments: supportPayload(sent).attachments,
          replyTo: parent?.id,
          ...(admin ? { telegramSourceMessageId: sent.message_id } : {}),
          telegramDestinationMessageId: delivered.message_id,
        })
        return sendJson(response, 201, { data: serializeSupportMessage(message) })
      }
      const contactPayment = path.match(/^\/api\/admin\/payments\/([a-f0-9]{24})\/contact$/i)
      if (contactPayment && request.method === 'POST') {
        if (!adminRequired('payments.view') || !adminRequired('support.reply')) return
        const payment = await getPayment(contactPayment[1])
        if (!payment) throw new WebError('Платёж не найден', 404)
        const existing = await SupportTicketModel.findOne({ userId: payment.userId, status: 'open' })
        const ticket =
          existing ||
          (await createSupportTicketForUser(telegram, payment.userId, undefined, {
            category: 'payment',
            paymentId: payment.id,
            teamId: payment.teamId,
            productIds: [payment.productId],
          }))
        return sendJson(response, 200, { data: { id: ticket.id } })
      }
      const receipt = path.match(/^\/api\/admin\/payments\/([a-f0-9]{24})\/receipt$/i)
      if (receipt && request.method === 'GET') {
        if (!adminRequired('payments.view')) return
        const payment = await getPayment(receipt[1])
        return await streamFile(telegram, payment?.receipt?.telegramFileId, response, 'receipt')
      }

      if (path === '/api/admin/payments' && request.method === 'GET') {
        if (!adminRequired('payments.view')) return
        return sendJson(response, 200, { data: await paymentRows(access!) })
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
        const unread = await unreadByTicket(tickets, true)
        const users = await peopleMap(tickets.map((t) => t.userId))
        return sendJson(response, 200, {
          data: tickets.map((ticket) => ({
            ...serializeSupportTicket(ticket),
            unread: unread.get(ticket.id) || 0,
            userId: ticket.userId,
            person: users?.get(ticket.userId),
          })),
        })
      }
      const contextMatch = path.match(/^\/api\/admin\/support\/([a-f\d]{24})\/(context|history)$/i)
      if (contextMatch && request.method === 'GET') {
        if (!adminRequired('support.view') || !access) return
        const load = contextMatch[2] === 'history' ? supportHistory : supportContext
        return sendJson(response, 200, { data: await load(contextMatch[1], access.permissions) })
      }
      if (adminSupportMatch && request.method === 'GET') {
        if (!adminRequired('support.view')) return
        const result = await getSupportTicketWithMessages(adminSupportMatch[1], undefined, params)
        if (!result)
          return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Conversation not found' } })
        const owner = result.ticket.userId
        const [people, memberships] = result.window?.partial ? [] : await Promise.all([
          peopleMap([owner]),
          access?.permissions.includes('teams.view') ? getUserTeams(owner) : undefined,
        ])
        const person = people?.get(owner)
        const teams = memberships?.map((t) => ({ name: t.name, id: t.id }))
        return sendJson(response, 200, {
          data: {
            ...serializeSupportTicket(result.ticket),
            ...result.window,
            typing: (typing.get(adminSupportMatch[1] + 'user') ?? 0) > Date.now(),
            userId: owner,
            person,
            teams,
            messages: result.messages.map(serializeSupportMessage),
          },
        })
      }
      if (request.method !== 'GET') return methodNotAllowed(response, ['GET'])

      const poll = /^\/api\/feature-votes\/(library|learning|forum)$/.exec(path)
      if (poll) {
        const field = '$featureVotes.' + poll[1]
        const [result] = await UserModel.aggregate([{ $group: {
          _id: null,
          yes: { $sum: { $cond: [{ $eq: [field, true] }, 1, 0] } },
          no: { $sum: { $cond: [{ $eq: [field, false] }, 1, 0] } },
          vote: { $max: { $cond: [{ $eq: ['$telegramId', uid] }, field, null] } },
        } }])
        return sendJson(response, 200, { data: {
          yes: result?.yes ?? 0, no: result?.no ?? 0, vote: result?.vote ?? null,
        } })
      }
      if (path === '/api/admin/feature-votes') {
        if (!adminRequired('overview.view')) return
        const [totals] = await UserModel.aggregate([{ $group: {
          _id: null,
          ...Object.fromEntries(['library', 'learning', 'forum'].flatMap(feature =>
            [true, false].map(vote => [feature + (vote ? 'Yes' : 'No'),
              { $sum: { $cond: [{ $eq: ['$featureVotes.' + feature, vote] }, 1, 0] } }]))),
        } }])
        return sendJson(response, 200, { data: totals || {} })
      }
      if (path === '/api/me') {
        const opened = params.get('visit') === '1'
        if (!user.firstWebVisitAt || opened) {
          const now = new Date()
          await UserModel.updateOne({ telegramId: uid }, {
            ...(!user.firstWebVisitAt && { $set: { firstWebVisitAt: now } }),
            ...(opened && { $max: { lastWebVisitAt: now } }),
          }, { timestamps: false })
        }
        return sendJson(response, 200, {
          data: {
            ...serializeUser(user),
            browserSession: browser,
            libraryVisible: visible,
            telegramId: uid,
            communityUrl,
            suggestedTeamName: generateTeamNameForUser(user),
            sidebar: user.sidebar,
            crmSidebar: access?.permissions.length ? user.crmSidebar : undefined,
            shortcuts: user.shortcuts,
            crmShortcuts: access?.permissions.length ? user.crmShortcuts : undefined,
            featureVotes: user.featureVotes,
            permissions: access?.permissions || [],
            canReadLogs: canReadLogs(access),
            canEditPaymentMethods: access?.active && access.role === 'superadmin',
            canEditDocuments: access?.active && access.role === 'superadmin',
            crmRole: access ? describeRole(access.role, uid, access.permissions) : undefined,
            roleGuide: access?.permissions.includes('admins.manage') ? roleGuide : undefined,
            pendingInviteCode: user.pendingInviteCode,
            avatarUrl: session.user.photo_url || null,
          },
        })
      }
      if (path === '/api/teams') {
        const [teams, methods] = await Promise.all([getUserTeams(uid), paymentMethods(), syncTeamPrices()])
        const crypto = methods.items.some(item => item.kind === 'crypto')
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
              .map((team) => teamOverview(team, uid, profiles, crypto)),
          ),
        })
      }
      if (teamMatch) {
        const [team] = await Promise.all([getTeamById(teamMatch[1]), syncTeamPrices()])
        if (!team || (team.ownerId !== uid && !isTeamMember(team, uid))) {
          return sendJson(response, 404, { error: { code: 'NOT_FOUND', message: 'Team not found' } })
        }
        const memberIds = team.members.map((member: any) => member.telegramId)
        const users = await UserModel.find({ telegramId: { $in: memberIds } })
          .select('telegramId username fio city church')
          .lean()
        const profiles = new Map(users.map((profile) => [profile.telegramId, profile]))
        return sendJson(response, 200, { data: await teamOverview(team, uid, profiles, (await paymentMethods()).items.some(item => item.kind === 'crypto')) })
      }
      if (path === '/api/products') {
        const [teams, copy, methods] = await Promise.all([
          getUserTeams(session.user.id), descriptions(), paymentMethods(), refreshProductPrices(),
        ])
        const crypto = methods.items.some(item => item.kind === 'crypto')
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
              description: copy.get(product.id) ?? product.description,
              cover: product.cover,
              priceRub: product.priceRub,
              priceUsd: product.priceUsd,
              priceUsdt: cryptoQuote(crypto, product.id),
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
        console.warn(
          `[API auth] ${request.method || 'UNKNOWN'} ${request.url?.split('?')[0] || '/'}: ${error.message}`,
        )
        return sendJson(response, 401, { error: { code: 'UNAUTHORIZED', message: error.message } })
      }
      console.error('API request failed:', error instanceof Error ? error.name : 'Unknown error')
      return sendJson(response, 500, {
        error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
      })
    }
  }
  return options.tls ? https.createServer(options.tls, handler) : http.createServer(handler)
}

export function startApiServer(options: ApiServerOptions) {
  const server = createApiServer(options)
  server.listen(options.port, options.host || '0.0.0.0', () => {
    console.log(`HUB API listening on ${options.host || '0.0.0.0'}:${options.port}`)
  })
  return server
}
