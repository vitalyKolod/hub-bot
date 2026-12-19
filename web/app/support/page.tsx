'use client'
import Link from 'next/link'
import { BookOpen, ChevronRight } from 'lucide-react'
import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { Heading } from '@/components/dashboard'
import { Tickets } from '@/components/support'
import { PageSkeleton } from '@/components/ui'

function SupportTickets() {
  const consultation = useSearchParams().get('consultation') === '1'
  return <Tickets consultation={consultation} />
}

export default function Support() {
  return (
    <main className="page">
      <Heading title="Поддержка" tools={false} />
      <Link href="/guide" className="card panel support-guide" aria-label="Открыть инструкции">
        <span className="guide-symbol"><BookOpen size={25} aria-hidden /></span>
        <div>
          <h2>Возможно, мы уже ответили на твой вопрос</h2>
          <p>Перед созданием обращения ознакомься с инструкциями. Возможно, там уже есть решение твоего вопроса.</p>
        </div>
        <span className="accent-button">Открыть инструкции <ChevronRight size={16} aria-hidden /></span>
      </Link>
      <Suspense fallback={<PageSkeleton />}><SupportTickets /></Suspense>
    </main>
  )
}
