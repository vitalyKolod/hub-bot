'use client'
import { useParams } from 'next/navigation'
import { useProducts } from '@/lib/data'
import { Heading } from '@/components/dashboard'
import { ProductInfo } from '@/components/product-info'
export default function ProductPage() {
  const { id } = useParams<{ id: string }>()
  const products = useProducts()
  return (
    <main className="page">
      <Heading title={products.data?.find((p) => p.id === id)?.name || 'Продукт'} />
      <ProductInfo products={products} key={id} id={id} />
    </main>
  )
}
