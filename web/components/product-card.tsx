'use client'

import '@/app/catalog/currency.css'
import { flyToCart, RollingValue } from './hub-motion'
import Link from 'next/link'
import { Check, ChevronRight, ShoppingCart, Wallet } from 'lucide-react'
import { useHub } from '@/lib/data'
import { useCartChange } from '@/lib/cart'
import type { Product, Subscription } from '@/lib/types'
import { ProductIcon, tint } from './subscription-card'
import { FlowButton } from './flow'
import { DialogTrigger } from './ui/dialog'
import { Button } from './ui/button'

export function catalogPrice(product: Product, sub?: Subscription) {
  const rates = product.id === 'propresenter' && sub?.status === 'active'
    ? sub.renewalPrices?.map(row => row.usd) : undefined
  const renewal = rates?.length ? Math.min(...rates) : null
  const usd = renewal ?? product.priceUsd
  const rub = renewal != null ? Math.round(renewal * 100)
    : product.priceRub ?? (usd == null ? null : Math.round(usd * 100))
  const usdt = renewal == null ? product.priceUsdt : sub?.renewalPrices?.find(row => row.usd === renewal)?.usdt
  return { rub, usdt, from: new Set(rates).size > 1 }
}

export function CatalogAmount({ rub, usdt, from = false }: { rub: number; usdt?: number | null; from?: boolean }) {
  return <>
    <RollingValue text={(from ? 'от ' : '') + rub.toLocaleString('ru-RU') + ' ₽'} />
    {usdt != null && <span className="annual-usdt"> / {usdt.toLocaleString('ru-RU')} USDT</span>}
  </>
}

export function price(product: Product, sub?: Subscription) {
  const { rub, from } = catalogPrice(product, sub)
  if (rub == null) return ''
  const dollars = product.priceRub == null
  return (from ? 'от ' : '') +
    (dollars ? rub / 100 : rub).toLocaleString('ru-RU') + (dollars ? ' $' : ' ₽')
}

export function CartAction({ product, compact = false }: { product: Product; compact?: boolean }) {
  const { team, busyProducts } = useHub()
  const toggle = useCartChange(team?.id)
  if (!product.cartable || team?.viewerRole !== 'owner') return null
  const added = team.cart.find((i) => i.product === product.id)
  const label = added ? 'Убрать из корзины' : 'Добавить в корзину'
  return (
    <Button
      variant="ghost"
      size={compact ? 'icon-lg' : 'default'}
      className={compact ? 'quick-cart' : 'secondary-button'}
      data-added={!!added}
      aria-label={label + ' · ' + product.name}
      title={label}
      disabled={toggle.isPending || busyProducts.includes(product.id)}
      onClick={event => {
        if (!added) flyToCart(event.currentTarget)
        toggle.mutate({ product: product.id, remove: added?.id })
      }}
    >
      <ShoppingCart className="size-[19px]" />
      {compact
        ? added && <Check className="cart-tick size-3.5" strokeWidth={3} />
        : added
          ? 'Убрать из корзины'
          : 'В корзину'}
    </Button>
  )
}

export function ProductPay({ product, sub, beforeCart }: { product: Product; sub?: Subscription; beforeCart?: () => void }) {
  const { team, openCart, busyProducts } = useHub()
  if (team?.viewerRole !== 'owner' || !product.cartable) return null
  const pending = sub?.status === 'pending' || sub?.renewalPending
  const label = sub?.status === 'active' ? 'Продлить подписку' : sub?.status === 'expired' ? 'Восстановить' : 'Купить'
  const renewal = sub?.status === 'active' ? <button className="secondary-button" disabled={busyProducts.includes(product.id)}>
    <Wallet size={19} />{label}
  </button> : undefined
  // A product already in the cart must be submitted via the cart workflow.
  if (!pending && team.cart.some((item) => item.product === product.id))
    return (
      <button className={renewal ? 'secondary-button' : 'accent-button'} aria-haspopup="dialog" onClick={() => { beforeCart?.(); openCart() }}>
        {renewal && <Wallet size={19} />}{label}
      </button>
    )
  // The confirmation dialog stays open when the refreshed team reports a pending payment.
  return (
    <>
      {pending && (
        <Link className="secondary-button" href="/payments">
          На проверке
        </Link>
      )}
      <div className="product-pay" hidden={pending}>
        <FlowButton trigger={renewal} entry="pay" product={product.id} teamId={team.id} label={label} disabled={busyProducts.includes(product.id)} />
      </div>
    </>
  )
}

export function ProductCard({ product: p, sub }: { product: Product; sub?: Subscription }) {
  const { team } = useHub()
  const active = sub?.status === 'active',
    pending = sub?.status === 'pending' || sub?.renewalPending
  const available = p.cartable && !pending && (!active || (sub.daysLeft ?? Infinity) <= 14)
  const buy = p.cartable && team?.viewerRole === 'owner' && !active
  const { rub, usdt, from } = catalogPrice(p, sub)
  return (
    <article className="card panel product" style={tint(p.id)}>
      <div className="product-heading">
        <ProductIcon id={p.id} />
        <h2><DialogTrigger>{p.name}</DialogTrigger></h2>
        {available && <CartAction product={p} compact />}
      </div>
      <div className="between product-foot">
        {rub != null ? (
          <div className="annual">
            <strong><CatalogAmount rub={rub} usdt={usdt} from={from} /></strong>
            <small>{p.id === 'propresenter' ? (active && sub.renewalPrices?.length ? 'Продление' : 'Подключение') + ' за устройство в год' : 'в год'}</small>
          </div>
        ) : (
          <strong>Открыть</strong>
        )}
        {active ? (
          <span className="owned">Активно</span>
        ) : buy ? (
          <ProductPay product={p} sub={sub} />
        ) : pending ? (
          <Link className="secondary-button" href="/payments">
            На проверке
          </Link>
        ) : (
          <ChevronRight className="product-next" size={18} />
        )}
      </div>
    </article>
  )
}
