export type SidebarRow = { path: string; label: string; hidden?: boolean }
export type CrmRole = { label: string; description: string; extra: string[] }
export type User = {
  canEditDocuments?: boolean
  canEditPaymentMethods?: boolean
  crmRole?: CrmRole
  roleGuide?: CrmRole[]
  libraryVisible?: boolean
  browserSession: boolean
  telegramId: number
  suggestedTeamName: string
  sidebar?: SidebarRow[]
  crmSidebar?: SidebarRow[]
  shortcuts?: string[]
  crmShortcuts?: string[]
  featureVotes?: { library?: boolean; learning?: boolean; forum?: boolean }
  communityUrl: string
  permissions: string[]
  canReadLogs: boolean
  pendingInviteCode?: string
  username: string | null
  fio: string | null
  city: string | null
  church: string | null
  registrationStatus: string
  avatarUrl: string | null
}
export type Subscription = {
  quote?: { quantity: number; rub: number | null; usdt: number | null; flow: number | null; opens: string | null }[]
  renewalPrices?: { flow: number | null; usd: number; usdt?: number | null }[]
  renewalPending?: boolean
  renewalDeclined?: boolean
  productId: string
  productName: string
  status: 'none' | 'pending' | 'active' | 'expired' | 'rejected'
  expiresAt: string | null
  daysLeft: number | null
  flowNumber: number | null
}
export type Member = {
  telegramId: number
  name: string
  username: string | null
  role: 'owner' | 'member'
  status: string
}
export type Team = {
  cart: { id: string; product: string }[]
  id: string
  name: string
  church: string | null
  city: string | null
  viewerRole: 'owner' | 'member'
  membersCount: number
  members: Member[]
  subscriptions: Subscription[]
}
export type Product = {
  id: string
  name: string
  description: string
  cover: string
  priceRub: number | null
  priceUsd: number | null
  priceUsdt?: number | null
  cartable: boolean
  active: boolean
}
export type SupportMessage = {
  reactions?: Partial<Record<'admin' | 'user', string>>
  id: string
  conversationId: string
  replyTo?: string
  readAt?: string | null
  senderType: 'user' | 'admin' | 'system'
  senderId: number | null
  text: string | null
  attachments: Array<{ type: string; fileName: string | null; mimeType: string | null }>
  createdAt: string
}
export type Conversation = {
  unread?: number
  typing?: boolean
  person?: import('@/components/contact').Person
  teams?: { name: string; id: string }[]
  productId?: string
  category?: string
  subcategory?: string
  userId: number
  id: string
  status: 'open' | 'closed'
  closedBy: 'admin' | 'user' | 'system' | null
  closedAt: string | null
  createdAt: string
  updatedAt: string
  messages?: SupportMessage[]
}
