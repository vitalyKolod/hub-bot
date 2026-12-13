'use client'
import Link from 'next/link'
import { Heading } from '@/components/dashboard'
import { Payments } from '@/components/payments'
export default function PaymentPage() {
  return (
    <main className="page">
      <Heading title="Платежи" tools={false}>
        <Link className="textlink" href="/admin">
          Управление
        </Link>
      </Heading>
      <Payments admin />
    </main>
  )
}
