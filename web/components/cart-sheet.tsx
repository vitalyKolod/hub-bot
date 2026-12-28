'use client'

import { RollingValue } from './hub-motion'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { RefObject } from 'react'
import { SectionArt } from './empty-art'
import { Trash2, UsersRound } from 'lucide-react'
import { count, useHub, useProducts } from '@/lib/data'
import type { Team } from '@/lib/types'
import { FlowButton } from './flow'
import { ProductIcon } from './subscription-card'
import { price } from './product-card'
import { useCartChange } from '@/lib/cart'
import { Button } from './ui/button'
import { Sheet, SheetContent, SheetTitle, SheetDescription, SheetClose } from './ui/sheet'
import { ErrorState } from './ui'

type Props = {
  team: Team
  open: boolean
  close: () => void
  trigger: RefObject<HTMLElement | null>
}

export function CartSheet({ team, open, close, trigger }: Props) {
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        if (!value) close()
      }}
    >
      <SheetContent
        side="right"
        className="cart-panel"
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          ;(event.target as HTMLElement).focus()
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          trigger.current?.focus({ preventScroll: true })
        }}
      >
        <header>
          <SheetTitle>Корзина</SheetTitle>
          <SheetDescription>
            <UsersRound size={15} />
            {team.name}
          </SheetDescription>
        </header>
        <CartContents team={team} />
      </SheetContent>
    </Sheet>
  )
}

function CartContents({ team }: { team: Team }) {
  const products = useProducts(),
    { busyProducts } = useHub(),
    remove = useCartChange(team.id)
  const path = usePathname()
  const items = team.cart.map((item) => ({ ...item, p: products.data?.find((p) => p.id === item.product) }))
  const total = items.reduce((sum, i) => sum + (i.p?.priceRub ?? 0), 0)
  const missing = items.some((i) => i.p?.priceRub == null)
  return (
    <>
      <div className="cart-scroll">
        {!items.length ? (
          <div className="cart-empty">
            <SectionArt kind="cart"/>
            <h3>Корзина пока пуста</h3>
            <p>Добавь подписки из каталога, чтобы оплатить их вместе.</p>
            <SheetClose asChild>
              {path === '/catalog' || path === '/cart' ? (
                <button className="secondary-button">К каталогу</button>
              ) : (
                <Link className="secondary-button" href="/catalog">
                  В каталог
                </Link>
              )}
            </SheetClose>
          </div>
        ) : products.isLoading ? (
          <div className="skeleton h-24" />
        ) : !products.data ? (
          <ErrorState retry={products.refetch} />
        ) : (
          <ul aria-label="Товары в корзине">
            {items.map(({ p, id, product }) => (
              <li key={id}>
                <ProductIcon id={product} />
                <div>
                  <strong>{p?.name || product}</strong>
                  <small>{p ? price(p) + ' в год' : 'Недоступно'}</small>
                </div>
                <Button
                  variant="ghost"
                  size="icon-lg"
                  aria-label={'Убрать ' + (p?.name || product)}
                  disabled={busyProducts.includes(product)}
                  onClick={() => remove.mutate({ product, remove: id })}
                >
                  <Trash2 className="size-[18px]" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {/* The receipt confirmation stays mounted after the server empties the cart. */}
      <footer hidden={!items.length || !products.data}>
        <div className="between" aria-live="polite">
          <div>
            Итого<small>{count(items.length, ['подписка', 'подписки', 'подписок'])} на год</small>
          </div>
          <strong>{missing ? '—' : <RollingValue text={total.toLocaleString('ru-RU') + ' ₽'} />}</strong>
        </div>
        <FlowButton
          entry="checkout"
          teamId={team.id}
          label="Оформить заказ"
          disabled={busyProducts.length > 0 || missing || !items.length}
        />
      </footer>
    </>
  )
}
