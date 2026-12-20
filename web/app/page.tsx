'use client'
import { CreateTeam } from '@/components/create-team'
import Link from 'next/link'
import { LatestNews } from '@/components/news'
import { Heading, Hero, Upcoming, Subscriptions } from '@/components/dashboard'
export default function Home() {
  return (
    <main className="page home-page flex flex-col">
      <Heading title="Главная" />
      <div className="dashboard">
        <Hero />
        <Upcoming />
        <CreateTeam compact />
        <Subscriptions limit={4} />
        <LatestNews />
      </div>
      <footer className="mt-auto flex flex-wrap justify-center gap-x-6 gap-y-2 py-4 text-sm text-[var(--muted)]">
        <Link className="hover:underline" href="/about">О сервисе</Link>
        <Link className="hover:underline" href="/privacy">Политика конфиденциальности</Link>
      </footer>
    </main>
  )
}
