import Link from 'next/link'
import { ChevronRight, Layers3, UsersRound, Headphones, ShoppingCart } from 'lucide-react'
import Image from 'next/image'
import type { Subscription } from '@/lib/types'
import { date } from '@/lib/data'
import { StatusBadge } from './status-badge'
const colors: Record<string, string> = {
  propresenter: '#ff7200',
  procontent: '#a664ff',
  cmg: '#ffac14',
  sunday_screens: '#b3c5fc',
  cgs: '#00cca4',
  storyloops: '#bbb2d9',
  yandex_360: '#ff4422',
}
export function tint(id: string) {
  return { '--tint': colors[id] || '#ff812e' } as React.CSSProperties
}
export function identify(label: string) {
  const text = label.toLowerCase().replace(/[^a-zа-я0-9]/g, '')
  return Object.entries({
    propresenter: 'propresenter',
    procontent: 'procontent',
    cmg: 'churchmotion',
    sunday_screens: 'sundayscreens',
    storyloops: 'storyloop',
    cgs: 'churchgoods',
    yandex_360: 'яндекс360',
  }).find(([, v]) => text.includes(v))?.[0]
}
export function ProductIcon({ id }: { id: string }) {
  const Fallback =
    id === 'add_member' ? UsersRound : id === 'cart' ? ShoppingCart : id === 'other' ? Headphones : Layers3
  return (
    <span className="product-icon" aria-hidden>
      {Object.hasOwn(colors, id) ? (
        <Image src={'/icons/' + id + '.svg'} width={64} height={64} alt="" unoptimized />
      ) : (
        <Fallback size={22} color="#ff812e" />
      )}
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
