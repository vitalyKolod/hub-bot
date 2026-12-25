import { ChevronRight, Layers3 } from 'lucide-react'
import { useProducts } from '@/lib/data'
import { ProductLogo, identify } from './subscription-card'
import type { Option } from './checkout'
import './subscription-prices.css'

function amount(value: number | null | undefined, symbol: string) {
  return value == null ? '—' : value.toLocaleString('ru-RU') + ' ' + symbol
}

export function SubscriptionPrices({ options, busy, unavailable, choose, error }: {
  options: Option[]
  busy: boolean
  unavailable: (option: Option) => boolean
  choose: (option: Option) => void
  error?: string
}) {
  const products = useProducts()
  const rows = options.map(option => {
    const id = identify(option.text)
    const product = products.data?.find(item => item.id === id)
    const rub = product?.priceRub ?? (product?.priceUsd == null ? null : Math.round(product.priceUsd * 100))
    return { option, id, product, rub }
  }).sort((a,b) => (b.rub ?? -1) - (a.rub ?? -1))
  return <section className="price-list card" aria-busy={busy || products.isLoading}>
    <div className="price-line price-head">
      <span><Layers3 size={16}/>Сервис</span><span>Цена в ₽</span><span>Цена в $</span>
    </div>
    {rows.map(({option, id, product, rub}) => {
      return <button key={option.index} className="price-line" disabled={busy || unavailable(option)}
        onClick={() => choose(option)}>
        <span><ProductLogo id={id} fallback={<Layers3 size={22}/>}/>{product?.name || option.text}</span>
        <span>{amount(rub, '₽')}</span>
        <span>{amount(product?.priceUsd, '$')}</span>
        <ChevronRight size={18} aria-hidden/>
      </button>
    })}
    {error && <p role="alert">{error}</p>}
    {products.isError && <p role="alert">Не удалось загрузить цены. <button onClick={() => products.refetch()}>Повторить</button></p>}
  </section>
}
