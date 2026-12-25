'use client'
import { useGridMotion } from '@/components/hub-motion'
import { useState, useRef } from 'react'
import { useHub, useProducts } from '@/lib/data'
import { Heading } from '@/components/dashboard'
import { ProductCard } from '@/components/product-card'
import { Choice, SearchBox } from '@/components/controls'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui'
export default function Catalog() {
  const grid = useGridMotion(useRef<HTMLDivElement>(null))
  const { team } = useHub(),
    products = useProducts()
  const [q, query] = useState(''),
    [filter, set] = useState('all')
  if (products.isLoading) return <PageSkeleton />
  const items = products.data?.filter((p) => {
    const active = team?.subscriptions.some((s) => s.productId === p.id && s.status === 'active')
    return (
      (filter === 'all' || (filter === 'mine' ? active : !active)) &&
      [p.name, p.description, p.id]
        .join(' ')
        .toLowerCase()
        .replace(/\s/g, '')
        .includes(q.toLowerCase().replace(/\s/g, ''))
    )
  })
  return (
    <main className="page">
      <Heading title="Каталог" />
      <div className="filters">
        <SearchBox label="Найти продукт" change={query} value={q} />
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
          {items.map((p) => (
            <ProductCard
              key={team?.id + ':' + p.id}
              product={p}
              sub={team?.subscriptions.find((s) => s.productId === p.id)}
            />
          ))}
        </div>
      ) : (
        <EmptyState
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
