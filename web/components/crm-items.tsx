import { Newspaper, LibraryBig, BookOpen, CircleUserRound, ClipboardCheck, Headphones, History, Inbox as InboxIcon, Layers3, LayoutDashboard, ReceiptText, UsersRound } from 'lucide-react'
import type { User } from '@/lib/types'

function ProPresenterMark({ size }: { size: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 256 256">
      <rect width="256" height="256" rx="56" fill="#303030" />
      <path fill="currentColor" d="M89 78 57 71q-15-2-15 14v87q0 17 16 14l31-6q-6-4-6-15V94q0-11 6-16"/><path stroke="currentColor" fill="none" strokeWidth="10" d="M104 83 196 60q13-3 13 12v113q0 16-14 13l-91-23q-10-3-10-14V97q0-11 10-14Z"/>
    </svg>
  )
}
function YandexMark({ size }: { size: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 300 300">
      <circle fill="#303030" cx="150" cy="150" r="150" />
      <g fill="currentColor"><ellipse cx="50" cy="150" rx="28" ry="69"/><ellipse cx="150" cy="150" rx="51" ry="87"/><ellipse cx="250" cy="150" rx="28" ry="69"/></g>
    </svg>
  )
}
export const crmGroups = [
  { title: '', items: [
    ['/admin/logs', 'Логи', History, 'logs'],
  ] },
  { title: 'Новости и рассылки', items: [
    ['/admin/news', 'Новости', Newspaper, 'broadcasts.send'],
  ] },
  { title: 'Суперадмин', items: [
    ['/admin', 'Обзор CRM', LayoutDashboard, 'overview.view'],
    ['/admin/review', 'Проверки', ClipboardCheck, 'review.manage'],
    ['/admin/payments', 'Платежи и финансы', ReceiptText, 'payments.view'],
    ['/admin/subscriptions', 'Подписки и цены', Layers3, 'subscriptions.view'],
  ] },
  { title: 'Админ +', items: [
    ['/admin/users', 'Пользователи', CircleUserRound, 'users.view'],
    ['/admin/teams', 'Команды', UsersRound, 'teams.view'],
  ] },
  { title: 'Админ', items: [
    ['/admin/requests', 'Заявки на поток ProPresenter', InboxIcon, 'requests.view'],
    ['/admin/streams', 'Потоки ProPresenter', ProPresenterMark, 'streams.view'],
    ['/admin/yandex', 'Яндекс 360', YandexMark, 'yandex.manage'],
    ['/admin/library', 'Контент', LibraryBig, 'library.manage'],
    ['/admin/lessons', 'Уроки', BookOpen, 'tutorials.view'],
    ['/admin/support', 'Обращения', Headphones, 'support.view'],
  ] },
] as const
export type CrmItem = (typeof crmGroups)[number]['items'][number]
const crmLinks = crmGroups.flatMap<CrmItem>(group => group.items)
export function canOpen(me: User, href: string, permission: string) {
  return href === '/admin/logs' ? me.canReadLogs : me.permissions.includes(permission)
}

const specialists: Record<string, string> = {
  '/admin/yandex': 'Направление Я360', '/admin/library': 'Волонтёр на загрузку',
  '/admin/lessons': 'Ментор', '/admin/support': 'Консультант',
}

export function visibleCrmGroups(me: User) {
  const items = crmLinks.filter(([path, , , permission]) => canOpen(me, path, permission))
  if (!me.permissions.includes('streams.view'))
    return items.map(item => ({ title: specialists[item[0]] ?? '', items: [item] }))
  return crmGroups.map(group => ({ title: group.title, items: group.items.filter(item => items.includes(item)) }))
}

export function crmHome(me: User) {
  return me.permissions.includes('overview.view') ? '/admin' :
    visibleCrmGroups(me).flatMap(group => group.items).find(([path]) => path !== '/admin/logs')?.[0] ?? '/admin/admins'
}

export const crmOptions = crmLinks.filter(([path]) => path !== '/admin')

export function crmShortcuts(me: User) {
  const defaults = me.permissions.includes('overview.view')
    ? ['/admin/payments', '/admin/support', '/admin/review']
    : crmOptions.filter(([href, , , permission]) => canOpen(me, href, permission)).slice(0, 3).map(([href]) => href)
  return (me.crmShortcuts ?? defaults)
    .flatMap(path => crmOptions.filter(([href, , , permission]) => href === path && canOpen(me, href, permission)))
}
