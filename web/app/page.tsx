'use client'
import { LatestNews } from '@/components/news'
import { Heading, Hero, Upcoming, Subscriptions } from '@/components/dashboard'
export default function Home() {
  return (
    <main className="page">
      <Heading title="Главная" />
      <div className="dashboard">
        <Hero />
        <Upcoming />
        <Subscriptions limit={4} />
        <LatestNews />
      </div>
    </main>
  )
}
