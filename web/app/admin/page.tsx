'use client'
import { PaymentCount, SupportCount } from '@/components/inbox'
import { Metrics } from '@/components/metrics'
import { Publish } from '@/components/publish'
import { ProductIcon } from '@/components/subscription-card'
import { History } from 'lucide-react'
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
  ['users.view', 'Пользователи', '/admin/users', UserRound],
  ['teams.view', 'Команды', '/admin/teams', UsersRound],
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
      <Heading tools={false} title="HUB CRM">
        {me.permissions.includes('broadcasts.send') && <Publish />}
      </Heading>
      {!me.permissions.length ? (
        <EmptyState title="Нет доступа" />
      ) : (
        <>
          <Metrics />
          <h2 className="mb-4 mt-7">Разделы CRM</h2>
          <div className="catalog crm-modules">
            {items
              .filter(
                ([perm, , key]) =>
                  me.permissions.includes(perm) ||
                  (key === '/admin/review' && me.permissions.includes('streams.view')),
              )
              .map(([, label, key, Icon]) => (
                <div className="card panel admin-item" key={key}>
                  {key === 'yandex' || key === 'streams' ? (
                    <ProductIcon id={key === 'streams' ? 'propresenter' : 'yandex_360'} />
                  ) : (
                    <Icon size={22} />
                  )}
                  {key.startsWith('/') ? (
                    <Link className="secondary-button" href={key}>
                      {label}
                      {key === '/admin/payments' && <PaymentCount />}
                      {key === '/admin/support' && <SupportCount admin />}
                    </Link>
                  ) : (
                    <FlowButton label={label} entry={key} secondary />
                  )}
                </div>
              ))}
            {me.canReadLogs && (
              <div className="card panel admin-item">
                <History size={22} />
                <Link className="secondary-button" href="/admin/logs">
                  Журнал действий
                </Link>
              </div>
            )}
          </div>
        </>
      )}
    </main>
  )
}
