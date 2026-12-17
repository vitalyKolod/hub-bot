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
  {
    title: '',
    items: [
      ['/admin', 'Обзор CRM', LayoutDashboard, ''],
      ['/admin/users', 'Пользователи', CircleUserRound, 'users.view'],
      ['/admin/teams', 'Команды', UsersRound, 'teams.view'],
      ['/admin/subscriptions', 'Подписки и цены', Layers3, 'subscriptions.view'],
      ['/admin/payments', 'Платежи', ReceiptText, 'payments.view'],
    ],
  },
  {
    title: 'Сервисы',
    items: [
      ['/admin/streams', 'Потоки ProPresenter', ProPresenterMark, 'streams.view'],
      ['/admin/requests', 'Заявки на поток', InboxIcon, 'requests.view'],
      ['/admin/yandex', 'Яндекс 360', YandexMark, 'streams.view'],
    ],
  },
  {
    title: 'Управление',
    items: [
      ['/admin/review', 'Проверки', ClipboardCheck, 'requests.view'],
      ['/admin/support', 'Обращения', Headphones, 'support.view'],
      ['/admin/library', 'Контент', LibraryBig, 'library.manage'],
      ['/admin/news', 'Новости', Newspaper, 'broadcasts.send'],
      ['/admin/lessons', 'Уроки', BookOpen, 'tutorials.view'],
      ['/admin/logs', 'Логи', History, 'logs'],
    ],
  },
] as const
export type CrmItem = (typeof crmGroups)[number]['items'][number]
const crmLinks = crmGroups.flatMap<CrmItem>(group => group.items)
export function canOpen(me: User, href: string, permission: string) {
  return permission === 'logs' ? me.canReadLogs : !permission || me.permissions.includes(permission) ||
    (href === '/admin/review' && me.permissions.includes('streams.view'))
}

export const crmOptions = crmLinks.filter(([path]) => path !== '/admin')

export function crmShortcuts(me: User) {
  return (me.crmShortcuts ?? ['/admin/payments', '/admin/support', '/admin/review'])
    .flatMap(path => crmOptions.filter(([href]) => href === path))
}
