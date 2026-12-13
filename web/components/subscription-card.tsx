import Link from 'next/link'
import {
  ChevronRight,
  MonitorPlay,
  Layers3,
  AudioLines,
  Aperture,
  Orbit,
  Sun,
  Play,
  Mail,
} from 'lucide-react'
import type { Subscription } from '@/lib/types'
import { date } from '@/lib/data'
import { StatusBadge } from './status-badge'
const icons: Record<string, [typeof Play, string]> = {
  propresenter: [MonitorPlay, '#55b6ff'],
  procontent: [Play, '#fb875f'],
  cmg: [AudioLines, '#b592ff'],
  sunday_screens: [Sun, '#fadb73'],
  storyloops: [Orbit, '#71e6ce'],
  cgs: [Aperture, '#ed85c2'],
  yandex_360: [Mail, '#ff7461'],
}
export function ProductIcon({ id }: { id: string }) {
  const [Icon, color] = icons[id] || [Layers3, '#ff8338']
  return (
    <span className="product-icon" style={{ color, background: color + '1a' }}>
      <Icon size={23} />
    </span>
  )
}
export function SubscriptionCard({ subscription: s }: { subscription: Subscription }) {
  return (
    <Link className="row" href={'/catalog/' + s.productId}>
      <ProductIcon id={s.productId} />
      <div className="grow">
        <strong>{s.productName}</strong>
        {s.expiresAt && <small>До {date(s.expiresAt)}</small>}
      </div>
      <StatusBadge subscription={s} />
      <ChevronRight className="end" size={18} />
    </Link>
  )
}
