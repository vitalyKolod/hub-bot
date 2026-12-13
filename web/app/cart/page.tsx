'use client'
import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { useHub, useProducts, useAction } from '@/lib/data'
import { Heading } from '@/components/dashboard'
import { FlowButton } from '@/components/flow'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui'
import { ProductIcon } from '@/components/subscription-card'
import { price } from '@/components/product-card'
export default function Cart() {
  const { team } = useHub(),
    products = useProducts(),
    remove = useAction()
  if (products.isLoading) return <PageSkeleton />
  const items =
    team?.cart.map((item) => ({ ...item, p: products.data?.find((p) => p.id === item.product) })) || []
  return (
    <main className="page">
      <Heading title="Корзина" />
      {(!team || !items.length) && (
        <EmptyState
          title="Корзина пока пуста"
          action={
            <Link className="secondary-button" href="/catalog">
              В каталог
            </Link>
          }
        />
      )}
      {/* Keep the dialog portal mounted while the submitted cart refreshes to empty. */}
      {team && !products.data && items.length > 0 ? (
        <ErrorState retry={products.refetch} />
      ) : (
        team && (
          <div className="dashboard" style={items.length ? undefined : { display: 'none' }}>
            <div className="card panel">
              {items.map(({ p, id, product }) => (
                <div className="row" key={id}>
                  <ProductIcon id={product} />
                  <strong className="grow">{p?.name || product}</strong>
                  {p && price(p)}
                  <button
                    aria-label={'Убрать ' + product}
                    className="icon-btn"
                    disabled={remove.isPending}
                    onClick={() =>
                      remove.mutate({ path: '/api/teams/' + team.id + '/cart', body: { remove: id } })
                    }
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              ))}
            </div>
            <div className="card panel stack">
              <h2>Итого</h2>
              <strong className="title">{items.reduce((sum, i) => sum + (i.p?.priceRub || 0), 0)} ₽</strong>
              <FlowButton entry="checkout" teamId={team.id} label="Оформить заказ" />
              <Link className="secondary-button" href="/catalog">
                В каталог
              </Link>
            </div>
          </div>
        )
      )}
    </main>
  )
}
