import { CircleCheck, CircleX, Clock3, Hourglass } from 'lucide-react'

export const paymentIcons = {
  pending: Clock3,
  processing: Hourglass,
  accepted: CircleCheck,
  rejected: CircleX,
}
export type PaymentStatus = keyof typeof paymentIcons
