'use client'

import { flyToCart, RollingValue } from './hub-motion'
import Link from 'next/link'
import { Check, ChevronRight, ShoppingCart, Wallet } from 'lucide-react'
import { useHub } from '@/lib/data'
import { useCartChange } from '@/lib/cart'
import type { Product, Subscription } from '@/lib/types'
import { ProductIcon, tint } from './subscription-card'
import { FlowButton } from './flow'
import { Button } from './ui/button'

export type Currency = 'RUB' | 'USD'

export function catalogPrice(product: Product, sub?: Subscription) {
  const rates = product.id === 'propresenter' && sub?.status === 'active'
    ? sub.renewalPrices?.map(row => row.usd) : undefined
  const rub = rates?.length ? Math.round(Math.min(...rates) * 100)
    : product.priceRub ?? (product.priceUsd == null ? null : Math.round(product.priceUsd * 100))
  return { rub, from: new Set(rates).size > 1 }
}

export function price(product: Product, sub?: Subscription, currency?: Currency) {
  const { rub, from } = catalogPrice(product, sub)
  if (rub == null) return ''
  const dollars = currency ? currency === 'USD' : product.priceRub == null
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

export function ProductPay({ product, sub }: { product: Product; sub?: Subscription }) {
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
      <button className={renewal ? 'secondary-button' : 'accent-button'} aria-haspopup="dialog" onClick={openCart}>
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

export function ProductCard({ product: p, sub, currency }: { product: Product; sub?: Subscription; currency?: Currency }) {
  const { team } = useHub()
  const active = sub?.status === 'active',
    pending = sub?.status === 'pending' || sub?.renewalPending
  const available = p.cartable && !pending && (!active || (sub.daysLeft ?? Infinity) <= 14)
  const buy = p.cartable && team?.viewerRole === 'owner' && !active
  const amount = price(p, sub, currency)
  const href = p.id === 'other' ? '/support' : '/catalog/' + p.id
  return (
    <article className="card panel product" style={tint(p.id)}>
      <div className="between">
        <ProductIcon id={p.id} />
        {available && <CartAction product={p} compact />}
      </div>
      <h2>
        <Link href={href}>{p.name}</Link>
      </h2>
      <p className="muted grow">
        {p.id === 'yandex_360' ? 'Поток, адреса почты и статус подключения.' : p.description}
      </p>
      <div className="between product-foot">
        {amount ? (
          <div className="annual">
            <strong><RollingValue text={amount} /></strong>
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
