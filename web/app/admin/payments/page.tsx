'use client'
import { useSearchParams } from 'next/navigation'
import { Heading } from '@/components/dashboard'
import { Payments } from '@/components/payments'
export default function PaymentPage() {
  const focus = useSearchParams().get('focus') || ''
  return (
    <main className="page">
      <Heading title="Платежи" tools={false} />

      <Payments key={focus} admin initialFocus={focus} />
    </main>
  )
}
