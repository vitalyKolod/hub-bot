'use client'
import { PaymentMethods } from '@/components/payment-methods'
import './methods.css'
import { useSearchParams } from 'next/navigation'
import { Heading } from '@/components/dashboard'
import { Payments } from '@/components/payments'
export default function PaymentPage() {
  const focus = useSearchParams().get('focus') || ''
  return (
    <main className="page">
      <Heading
        title={
          <div className="payment-title">
            <h1>Платежи</h1>
            <PaymentMethods />
          </div>
        }
        tools={false}
      />

      <Payments key={focus} admin initialFocus={focus} />
    </main>
  )
}
