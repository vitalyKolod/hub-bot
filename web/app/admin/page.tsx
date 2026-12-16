'use client'
import { Heading } from '@/components/dashboard'
import { Metrics } from '@/components/metrics'
import { Publish } from '@/components/publish'
import { EmptyState } from '@/components/ui'
import { useHub } from '@/lib/data'

export default function Admin() {
  const { me } = useHub()
  return (
    <main className="page">
      <Heading tools={false} title="ХАБ CRM">
        <div className="crm-actions">
          <Publish disabled={!me.permissions.includes('broadcasts.send')} />
        </div>
      </Heading>
      {me.permissions.length ? <Metrics /> : <EmptyState title="Нет доступа" />}
    </main>
  )
}
