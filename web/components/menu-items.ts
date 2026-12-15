import { BookOpen, GraduationCap, Headphones, House, LayoutGrid, LibraryBig, ReceiptText, ShoppingCart, UsersRound } from 'lucide-react'
import type { Team, User } from '@/lib/types'

export const navGroups = [
  { title: 'Кабинет', items: [
    ['/', 'Главная', House],
    ['/teams', 'Команды', UsersRound],
    ['/library', 'Библиотека контента', LibraryBig],
  ] },
  { title: 'Покупки', items: [
    ['/catalog', 'Каталог', LayoutGrid],
    ['/cart', 'Корзина', ShoppingCart],
    ['/payments', 'Платежи', ReceiptText],
  ] },
  { title: 'Помощь и обучение', items: [
    ['/support', 'Поддержка', Headphones],
    ['/guide', 'Инструкции', BookOpen],
    ['/learning', 'Обучение', GraduationCap],
  ], community: true },
] as const
export type NavItem = (typeof navGroups)[number]['items'][number]
export const nav = navGroups.flatMap<NavItem>(group => group.items)
export function shortcutOptions(team?: Team) {
  return nav.filter(([href]) => href !== '/' && (href !== '/cart' || team?.viewerRole === 'owner'))
}
export function shortcuts(me: User, team?: Team) {
  const available = shortcutOptions(team)
  return (me.shortcuts ?? ['/teams', '/support', '/catalog']).flatMap(path =>
    available.filter(([href]) => href === path))
}
export function dockLabel([path, label]: NavItem) {
  return path === '/library' ? 'Контент' : label
}
