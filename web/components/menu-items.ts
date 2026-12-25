import { MessagesSquare, Newspaper, BookOpen, GraduationCap, Headphones, House, Layers3, LayoutGrid, LibraryBig, ReceiptText, UsersRound } from 'lucide-react'
import type { CrmItem } from './crm-items'
import type { User } from '@/lib/types'

export const navGroups = [
  { title: '', items: [
    ['/', 'Главная', House],
    ['/news', 'Новости', Newspaper],
    ['/forum', 'Форум', MessagesSquare],
  ] },
  { title: 'Кабинет', items: [
    ['/teams', 'Команды', UsersRound],
    ['/subscriptions', 'Подписки', Layers3],
    ['/library', 'Библиотека контента', LibraryBig],
  ] },
  { title: 'Покупки', items: [
    ['/catalog', 'Каталог', LayoutGrid],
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
export function availableShortcuts(me: User) {
  return shortcutOptions.filter(([href]) => href !== '/library' || me.libraryVisible)
}
export function shortcuts(me: User) {
  const available = availableShortcuts(me)
  return (me.shortcuts ?? ['/teams', '/support', '/catalog']).flatMap(path =>
    available.filter(([href]) => href === (path === '/cart' ? '/subscriptions' : path)))
}
const shortLabels: Record<string, string> = {
  '/library': 'Контент',
  '/admin/users': 'Люди',
  '/admin/subscriptions': 'Подписки',
  '/admin/streams': 'Потоки',
  '/admin/requests': 'Заявки',
  '/admin/yandex': 'Яндекс 360',
}
export function dockLabel([path, label]: NavItem | CrmItem) {
  return shortLabels[path] ?? label
}
