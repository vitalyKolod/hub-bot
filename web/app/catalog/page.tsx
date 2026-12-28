'use client'
import { useGridMotion } from '@/components/hub-motion'
import { useState, useRef } from 'react'
import { useHub, useProducts } from '@/lib/data'
import { Heading } from '@/components/dashboard'
import './currency.css'
import { catalogPrice, ProductCard, type Currency } from '@/components/product-card'
import { Choice, SearchBox } from '@/components/controls'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui'
export default function Catalog() {
  const grid = useGridMotion(useRef<HTMLDivElement>(null))
  const { team } = useHub(),
    products = useProducts()
  const [currency, setCurrency] = useState<Currency>('RUB')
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
        <div className="currency-switch" data-usd={currency === 'USD'} role="group" aria-label="Валюта цен, 1 доллар равен 100 рублям" title="1 $ = 100 ₽">
          {(['RUB', 'USD'] as const).map(unit => <button key={unit} aria-pressed={currency === unit}
            onClick={() => setCurrency(unit)}>{unit === 'RUB' ? '₽ RUB' : '$ USD'}</button>)}
        </div>
      </div>
      {!items ? (
        <ErrorState retry={products.refetch} />
      ) : items.length ? (
        <div ref={grid} className="catalog showcase">
          {items.map(({ p, sub }) => (
            <ProductCard
              key={team?.id + ':' + p.id}
              product={p}
              currency={currency}
              sub={sub}
            />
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
