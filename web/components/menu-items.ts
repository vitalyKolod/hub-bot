import { BookOpen, GraduationCap, Headphones, House, LayoutGrid, LibraryBig, ReceiptText, ShoppingCart, UsersRound } from 'lucide-react'
import type { User } from '@/lib/types'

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
export const shortcutOptions = nav.filter(([href]) => href !== '/')
export function shortcuts(me: User) {
  return (me.shortcuts ?? ['/teams', '/support', '/catalog']).flatMap(path =>
    shortcutOptions.filter(([href]) => href === path))
}
export function dockLabel([path, label]: NavItem) {
  return path === '/library' ? 'Контент' : label
}
