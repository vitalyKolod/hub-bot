'use client'
import { Heading } from '@/components/dashboard'
import { Payments } from '@/components/payments'
export default function PaymentPage() {
  return (
    <main className="page">
      <Heading title="Платежи" tools={false} />

      <Payments admin />
    </main>
  )
}
