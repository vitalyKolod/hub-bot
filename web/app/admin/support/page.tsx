'use client'
import Link from 'next/link'
import { Heading } from '@/components/dashboard'
import { Tickets } from '@/components/support'
export default function Support() {
  return (
    <main className="page">
      <Heading title="Поддержка" tools={false}>
        <Link className="textlink" href="/admin">
          Управление
        </Link>
      </Heading>
      <Tickets admin />
    </main>
  )
}
