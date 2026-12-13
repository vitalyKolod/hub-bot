'use client'
import { Heading, Subscriptions, Upcoming } from '@/components/dashboard'
import Link from 'next/link'
import { useHub } from '@/lib/data'
import { FlowButton } from '@/components/flow'
export default function SubscriptionPage() {
  const { team } = useHub()
  return (
    <main className="page">
      <Heading title="Подписки" />
      <div className="dashboard">
        <div className="stack">
          <Subscriptions />
          {team && (
            <FlowButton
              secondary
              entry="team_propresenter"
              teamId={team.id}
              label="ProPresenter и устройства"
            />
          )}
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
