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
  return <section className="price-list card" aria-busy={busy || products.isLoading}>
    <div className="price-line price-head">
      <span><Layers3 size={16}/>Сервис</span><span>Цена в ₽</span><span>Цена в $</span>
    </div>
    {['ProPresenter', 'Контент для экранов'].map((title, index) => {
      const group = options.filter(option => ['propresenter','cloud','storage'].includes(identify(option.text) || '') === (index === 0))
      if (!group.length) return null
      return <section key={title}>
        <h2 className="price-category">{title}</h2>
        {group.map(option => {
      const id = identify(option.text)
      const product = products.data?.find(item => item.id === id)
      const addon = id === 'cloud' || id === 'storage'
      const usd = addon ? Number(option.text.split(' · ').at(-1)?.replace(' $', '')) : product?.priceUsd
      return <button key={option.index} className="price-line" disabled={busy || unavailable(option)}
        onClick={() => choose(option)}>
        <span><ProductLogo id={addon ? 'propresenter' : id} fallback={<Layers3 size={22}/>}/>{id === 'propresenter' ? 'Presenter · новые подключения' : addon ? option.text.split(' · ').slice(0, -1).join(' · ') : product?.name || option.text}</span>
        <span>{amount(product?.priceRub, '₽')}</span>
        <span>{amount(usd, '$')}{id === 'propresenter' && <small className="block">за место в год</small>}</span>
        <ChevronRight size={18} aria-hidden/>
      </button>
        })}
      </section>
    })}
    {error && <p role="alert">{error}</p>}
    {products.isError && <p role="alert">Не удалось загрузить цены. <button onClick={() => products.refetch()}>Повторить</button></p>}
  </section>
}
