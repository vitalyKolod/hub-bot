'use client'
import { Heading, Hero, Upcoming, Subscriptions, QuickLinks } from '@/components/dashboard'
export default function Home() {
  return (
    <main className="page">
      <Heading title="Главная" />
      <div className="dashboard">
        <Hero />
        <Upcoming />
        <Subscriptions limit={4} />
        <QuickLinks />
      </div>
    </main>
  )
}
