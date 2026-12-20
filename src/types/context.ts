import type { Context, SessionFlavor } from 'grammy'

export type SessionData = {
  payment: null | {
    paymentId?: string
    product: string
    teamId?: string
    campus?: import('../services/campusStore.js').CampusBill
    renewalCampaignId?: string
    renewalDeviceIds?: string[]
    method: string | null
    volunteerId?: number
    rubMethod?: string | null
    network?: string
    rubType?: 'card' | 'sbp'
    rubCardType?: 'mir' | 'mastercard'
    rubBank?: 'tbank' | 'ozon' | 'alfa'
  }
  teamInput?: { id: string; kind: 'rename' | 'search' }
  webInviteRecipient?: number
  waitingForReceipt?: boolean
  volunteerId?: number
  waitingForVolunteer?: boolean
  editingField?: 'fio' | 'city' | 'church' | 'prop_stream_no' | 'screens_end_date'
  webLogin?: string
  adminMode?: 'waiting_broadcast'
  broadcastDraft?: {
    audience: 'all' | 'stream'
    flowNumber?: number
    sourceChatId?: number
    messageIds: number[]
    mediaGroupId?: string
    isSending?: boolean
    includeHub?: boolean
  }
  supportUiMessageId?: number
  supportUiOpened?: boolean
  supportDraft?: import('../services/supportContext.js').SupportDraft
  inSupportMode?: boolean
  isExtension: boolean
  supportThreadId?: number
  supportPanelMessageId?: number
  paymentReject?: {
    paymentId: string
    chatId: number
    messageId: number
  }
  waitingForPaymentRejectReason?: boolean
  activeConversationId?: string
  deviceDraft?: { mode: 'user_name' | 'replace_name' | 'admin_name' | 'admin_replace' | 'slot_name' | 'seats_name'; teamId: string; flowNumber: number; name?: string; deviceId?: string; adminMessageId?: number }
  campus?: import('../handlers/campus.handlers.js').CampusSession
  propWaitlistDraft?: { unitCents?: number; teamId: string; step: 'count' | 'confirm' | 'final'; deviceCount?: number }
}

export type MyContext = Context & SessionFlavor<SessionData>
