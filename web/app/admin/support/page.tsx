'use client'
import { BackLink } from '@/components/dashboard'
import { Tickets } from '@/components/support'
export default function Support() {
  return (
    <main className="page">
      <BackLink />

      <Tickets admin />
    </main>
  )
}
