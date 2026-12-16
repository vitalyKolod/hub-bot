'use client'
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
      <Suspense fallback={<PageSkeleton />}><SupportTickets /></Suspense>
    </main>
  )
}
