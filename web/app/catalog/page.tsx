'use client'
import { useHub, useProducts } from '@/lib/data'
import { Heading } from '@/components/dashboard'
import { ProductCard } from '@/components/product-card'
import { ErrorState, PageSkeleton } from '@/components/ui'
export default function Catalog() {
  const { team } = useHub(),
    products = useProducts()
  if (products.isLoading) return <PageSkeleton />
  return (
    <main className="page">
      <Heading title="Каталог" />
      {!products.data ? (
        <ErrorState retry={products.refetch} />
      ) : (
        <div className="catalog">
          {products.data.map((p) => (
            <ProductCard key={p.id} product={p} sub={team?.subscriptions.find((s) => s.productId === p.id)} />
          ))}
        </div>
      )}
    </main>
  )
}
