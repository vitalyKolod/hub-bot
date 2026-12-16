'use client'
import { Heading } from '@/components/dashboard'
import { FlowButton } from '@/components/flow'
import { PlayCircle } from 'lucide-react'
import Link from 'next/link'
export default function Guide() {
  return (
    <main className="page">
      <Heading tools={false} title="Инструкции" />
      <section className="card panel stack">
        <h2>Помощь по сервису «ХАБ»</h2>
        <div className="guide-links">
          <Link className="secondary-button" href="/learning"><PlayCircle size={17} />Видеоуроки</Link>
          {[
            ['faq_hub', 'Вопросы о сервисе «ХАБ»'],
            ['about_payment', 'Как оплатить'],
            ['legal', 'Условия использования'],
          ].map(([entry, label]) => (
            <FlowButton key={entry} secondary label={label} entry={entry} />
          ))}
        </div>
        <Link className="textlink" href="/support">
          Написать в поддержку
        </Link>
      </section>
    </main>
  )
}
