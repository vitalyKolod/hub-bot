'use client'
import Link from 'next/link'
import {
  UsersRound,
  UserRound,
  Layers3,
  MonitorPlay,
  Mail,
  ShieldCheck,
  BookOpen,
  Megaphone,
  Inbox,
  ReceiptText,
  Headphones,
  ClipboardCheck,
} from 'lucide-react'
import { Heading } from '@/components/dashboard'
import { FlowButton } from '@/components/flow'
import { useHub } from '@/lib/data'
import { EmptyState } from '@/components/ui'
const items = [
  ['users.view', 'Пользователи', 'users', UserRound],
  ['teams.view', 'Команды', 'teams', UsersRound],
  ['subscriptions.view', 'Подписки и цены', 'subscriptions', Layers3],
  ['payments.view', 'Платежи', '/admin/payments', ReceiptText],
  ['streams.view', 'Потоки ProPresenter', 'streams', MonitorPlay],
  ['requests.view', 'Заявки на поток', 'requests', Inbox],
  ['requests.view', 'Проверки', '/admin/review', ClipboardCheck],
  ['streams.view', 'Яндекс 360', 'yandex', Mail],
  ['support.view', 'Поддержка', '/admin/support', Headphones],
  ['tutorials.view', 'Уроки', 'lessons', BookOpen],
  ['admins.view', 'Администраторы', 'admins', ShieldCheck],
  ['broadcasts.send', 'Рассылка', 'broadcast', Megaphone],
] as const
export default function Admin() {
  const { me } = useHub()
  return (
    <main className="page">
      <Heading tools={false} title="Управление" />
      {!me.permissions.length ? (
        <EmptyState title="Нет доступа" />
      ) : (
        <div className="catalog">
          {items
            .filter(
              ([perm, , key]) =>
                me.permissions.includes(perm) ||
                (key === '/admin/review' && me.permissions.includes('streams.view')),
            )
            .map(([, label, key, Icon]) => (
              <div className="card panel admin-item" key={key}>
                <Icon size={22} />
                {key.startsWith('/') ? (
                  <Link className="secondary-button" href={key}>
                    {label}
                  </Link>
                ) : (
                  <FlowButton label={label} entry={key} secondary />
                )}
              </div>
            ))}
        </div>
      )}
    </main>
  )
}
