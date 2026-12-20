import { Layers3, UsersRound, Headphones, ShoppingCart } from 'lucide-react'
import Image from 'next/image'
const colors: Record<string, string> = {
  propresenter: '#ff7200',
  procontent: '#a664ff',
  cmg: '#ffac14',
  sunday_screens: '#b3c5fc',
  cgs: '#00cca4',
  storyloops: '#bbb2d9',
  yandex_360: '#ff4422',
}
export function tint(id: string) {
  return { '--tint': colors[id] || '#ff812e' } as React.CSSProperties
}
export function identify(label: string) {
  const text = label.toLowerCase().replace(/[^a-zа-я0-9]/g, '')
  if (/^хранилище[0-9]+гб/.test(text)) return 'storage'
  return Object.entries({
    cloud: 'cloudeditor',
    propresenter: 'propresenter',
    procontent: 'procontent',
    cmg: 'churchmotion',
    sunday_screens: 'sundayscreens',
    storyloops: 'storyloop',
    cgs: 'churchgoods',
    yandex_360: 'яндекс360',
  }).find(([, v]) => text.includes(v))?.[0]
}
export function ProductLogo({ id, fallback = null }: { id?: string; fallback?: React.ReactNode }) {
  return id && (Object.hasOwn(colors, id) || ['add_member', 'cart', 'other'].includes(id)) ? <ProductIcon id={id} /> : fallback
}
export function ProductIcon({ id }: { id: string }) {
  const Fallback =
    id === 'add_member' ? UsersRound : id === 'cart' ? ShoppingCart : id === 'other' ? Headphones : Layers3
  return (
    <span className="product-icon" aria-hidden>
      {Object.hasOwn(colors, id) ? (
        <Image src={id === 'cgs' ? '/icons/cgs.png' : '/icons/' + id + '.svg'} width={64} height={64} alt="" unoptimized />
      ) : (
        <Fallback size={22} color="#ff812e" />
      )}
    </span>
  )
}
