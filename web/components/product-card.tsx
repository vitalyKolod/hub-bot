import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import type { Product, Subscription } from '@/lib/types'
import { ProductIcon, tint } from './subscription-card'
import { StatusBadge } from './status-badge'
export function price(product: Product) {
  return product.priceRub != null
    ? product.priceRub + ' ₽'
    : product.priceUsd != null
      ? product.priceUsd + ' $'
      : ''
}
export function ProductCard({ product: p, sub }: { product: Product; sub?: Subscription }) {
  return (
    <Link
      href={p.id === 'other' ? '/support' : '/catalog/' + p.id}
      className="card panel product"
      style={tint(p.id)}
    >
      <div className="between">
        <ProductIcon id={p.id} />
        {sub && <StatusBadge subscription={sub} />}
      </div>
      <h2>{p.name}</h2>
      <p className="muted grow">
        {p.id === 'yandex_360' ? 'Поток, адреса почты и статус подключения.' : p.description}
      </p>
      <div className="between">
        <strong>{price(p) || 'Открыть'}</strong>
        <ChevronRight size={18} />
      </div>
    </Link>
  )
}
