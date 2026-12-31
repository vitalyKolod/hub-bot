'use client'
import { useGridMotion } from '@/components/hub-motion'
import { useState, useRef } from 'react'
import { useHub, useProducts } from '@/lib/data'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { FlowButton, ProductFlow } from '@/components/flow'
import { ProductInfo } from '@/components/product-info'
import './preview.css'
import { Heading } from '@/components/dashboard'
import { catalogPrice, ProductCard } from '@/components/product-card'
import { Choice, SearchBox } from '@/components/controls'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui'
export default function Catalog() {
  const grid = useGridMotion(useRef<HTMLDivElement>(null))
  const { team } = useHub(),
    products = useProducts()
  const [q, query] = useState(''),
    [filter, set] = useState('all')
  if (products.isLoading) return <PageSkeleton />
  const term = q.toLowerCase().replace(/\s/g, '')
  const items = products.data?.map(p => {
    const sub = team?.subscriptions.find(s => s.productId === p.id)
    return { p, sub, rub: catalogPrice(p, sub).rub }
  }).filter(({ p, sub }) => {
    const active = sub?.status === 'active'
    return (
      (filter === 'all' || (filter === 'mine' ? active : !active)) &&
      [p.name, p.description, p.id]
        .join(' ')
        .toLowerCase()
        .replace(/\s/g, '')
        .includes(term)
    )
  }).sort((a, b) => (b.rub ?? -1) - (a.rub ?? -1))
  return (
    <main className="page">
      <Heading title="Каталог" />
      <div className="filters catalog-tools">
        <SearchBox delay={0} label="Найти продукт" change={query} value={q} />
        <Choice
          value={filter}
          change={set}
          label="Фильтр продуктов"
          options={{ all: 'Все продукты', mine: 'Мои подписки', available: 'Без подписки' }}
        />
      </div>
      {!items ? (
        <ErrorState retry={products.refetch} />
      ) : items.length ? (
        <div ref={grid} className="catalog showcase">
          {items.map(({ p, sub }) => (
            <CatalogItem key={team?.id + ':' + p.id} product={p} sub={sub} products={products} />
          ))}
        </div>
      ) : (
        <EmptyState art="search"
          title="Ничего не найдено"
          action={
            <button
              className="textlink"
              onClick={() => {
                query('')
                set('all')
              }}
            >
              Сбросить фильтры
            </button>
          }
        />
      )}
    </main>
  )
}

function CatalogItem({ products, product, sub }: React.ComponentProps<typeof ProductCard> & {
  products: ReturnType<typeof useProducts>
}) {
  const [open, setOpen] = useState(false)
  const [flow, setFlow] = useState<React.ComponentProps<typeof FlowButton>>()
  return (
    <Dialog open={open} onOpenChange={next => {
      if (next) setFlow(undefined)
      setOpen(next)
    }}>
      <ProductCard product={product} sub={sub} />
      {flow ? <FlowButton {...flow} inDialog /> : (
        <DialogContent className="catalog-preview" aria-describedby={undefined}>
          <ProductFlow.Provider value={setFlow}>
            <ProductInfo id={product.id} products={products} closePreview={() => setOpen(false)} />
          </ProductFlow.Provider>
        </DialogContent>
      )}
    </Dialog>
  )
}
