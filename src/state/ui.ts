import { AsyncLocalStorage } from 'node:async_hooks'
export type ScreenId =
  | 'main'
  | 'yandex360'
  | 'profile'
  | 'my_subscriptions'
  | 'cart'
  | 'team_list'
  | 'team'
  | 'team_propresenter'
  | 'team_content'
  | 'team_members'
  | 'owner_pick'
  | 'owner_ok'
  | 'devices'
  | 'create_team_info'
  | 'team_about'
  | 'create_team_name'
  | 'add_subscription'
  | 'propresenter'
  | 'prop_has_stream'
  | 'propresenter_no_stream'
  | 'propresenter_streams'
  | 'propresenter_confirm'
  | 'prop_no_stream'
  | 'pro_content'
  | 'faq_propresenter'
  | 'contentScreens'
  | 'admin_chat'
  | 'faq_learning'
  | 'about_payment'
  | 'faq_other'
  | 'add_volunteer'
  | 'rub_payment'
  | 'crypto_payment'
  | 'crypto_method'
  | 'chat'
  | 'paid'
  | 'help'
  | 'faq_hub'
  | 'faq_content_screens'
  | 'legal'
  | 'payment'
  | 'payment_details'
  | 'pay_method'
  | 'payment_info'
  | 'other'
  | 'support'
  | 'rub_card_methods'
  | 'rub_methods'
  | 'rub_sbp_methods'
  | 'end_support'
  | 'team_invite'
  | 'tutorials'
  | 'tutorial_topic'
  | 'tutorial'

export type StackEntry = {
  screen: ScreenId
  params?: any
}

export type OrderSummary = {
  product: string
  name: string
  rub?: number | null
  usd?: number | null
  extension?: boolean
  methodIcons?: Record<string, { icon: string; zoom?: number }>
  transfer?: { zoom?: number; icon?: string; method: string; details: string; receiver?: string }
}

type CardPerson = { id: number; name: string; username?: string | null }
export type AdminCard =
  | { kind: 'user'; person: CardPerson; hasWebVisit: boolean; city?: string | null; church?: string | null; registered: boolean; missing?: string[]
      teams: { id: string; name: string; owner: boolean }[] }
  | { kind: 'team'; id: string; name: string; owner: CardPerson; members: (CardPerson & { canOwn: boolean })[]
      devices: string[]; products: { id: string; name: string; status: string; days?: number
        expiry?: string; flow?: number; login?: string; password?: string; chat?: boolean }[] }

export type YandexStreamSummary = {
  name: string; active: boolean; members: number; occupied: number; capacity: number; endsAt: string | null
}

export type UiState = {
  devicePanel?: ReturnType<typeof import('../screens/devicePanel.js').devicePanel>['panel']
    | { view: 'stream'; number: number; capacity: number; rows: { name: string; own: boolean }[] }
    | { view: 'activation'; team: string; used: number; total: number
        access: { number?: number; email?: string; password?: string; expires?: string }[] }
  picker?: { kind: 'team'; telegramId: number } | { kind: 'yandex'; streamId: string }
  teamCreator?: { fio: string; city: string; church: string }
  subscriptionTeams?: Record<string, Awaited<ReturnType<typeof import('../services/teamRows.js').teamRows>>[number]>
  streamRows?: Record<string, { name: string; owner?: string; personId?: number; seats?: number }>
  renewalGroups?: { title: string; rows: string[] }[]
  proStream?: { number: number; active: boolean } & (
    | { view: 'card'; teams: number; users: number; devices: number }
    | { view: 'teams'; teams: number; users: number; capacity: number }
    | { view: 'devices'; devices: number; names: string[] }
  )
  proStreams?: { collecting: boolean; number: number; active: boolean; expires: string | null; capacity: number; teams: number; users: number }[]
  yandex?: { view: 'list'; streams: (YandexStreamSummary & { callback: string })[]; pending: number }
    | { view: 'stream'; stream: YandexStreamSummary; chat: string }
    | { view: 'create' }
    | { view: 'queue' }
  userDeleted?: boolean
  deleteUser?: { id: number; name: string; owned: number; memberships: number }
  card?: AdminCard
  rolePicker?: { change: boolean; current?: string }
  accessGroups?: { label: string; options: { label: string; enabled: boolean; callback?: string }[] }[]
  fields?: { title: string; product?: string; permission: string; personId?: number; rows: {
    label: string; value: string; callback?: string; secret?: boolean; draft?: string; menu?: boolean
  }[] }
  order?: OrderSummary
  receiptSubmitted?: boolean
  userId: number
  uiMessageId?: number
  current: ScreenId
  currentParams?: any
  stack: StackEntry[]
}

export const webNavigation = new AsyncLocalStorage<UiState>()
const ui = new Map<number, UiState>()

export function getUi(userId: number): UiState {
  const local = webNavigation.getStore()
  if (local?.userId === userId) return local
  let s = ui.get(userId)
  if (!s) {
    s = { userId, current: 'main', stack: [] }
    ui.set(userId, s)
  }
  return s
}

export function setUiMessageId(userId: number, messageId: number) {
  const s = getUi(userId)
  s.uiMessageId = messageId
}

export function goTo(userId: number, screen: ScreenId, params?: any) {
  const s = getUi(userId)
  if (s.current !== screen) {
    s.stack.push({ screen: s.current, params: s.currentParams })
  }
  s.current = screen
  s.currentParams = params
}

export function goBack(userId: number): StackEntry {
  const s = getUi(userId)
  const prev = s.stack.pop()
  if (prev) {
    s.current = prev.screen
    s.currentParams = prev.params
  }
  return { screen: s.current, params: s.currentParams }
}

export function goHome(userId: number) {
  const s = getUi(userId)
  s.stack = []
  s.current = 'main'
  s.currentParams = undefined
}
