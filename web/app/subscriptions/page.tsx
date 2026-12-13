'use client'
import { Heading, Subscriptions, Upcoming } from '@/components/dashboard'
import Link from 'next/link'
export default function SubscriptionPage() {
  return (
    <main className="page">
      <Heading title="Подписки" />
      <div className="dashboard">
        <div className="stack">
          <Subscriptions />
        </div>
        <div className="stack">
          <Upcoming />
          <Link className="secondary-button" href="/payments">
            История платежей
          </Link>
        </div>
      </div>
    </main>
  )
}
