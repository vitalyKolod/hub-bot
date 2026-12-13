'use client'
import { Heading } from '@/components/dashboard'
import { Tickets } from '@/components/support'
export default function Support() {
  return (
    <main className="page">
      <Heading title="Поддержка" tools={false} />

      <Tickets admin />
    </main>
  )
}
