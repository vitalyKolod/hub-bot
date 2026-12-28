'use client'
import { useState } from 'react'
import { redirect } from 'next/navigation'
import { crmHome } from '@/components/crm-items'
import { Heading } from '@/components/dashboard'
import { Metrics } from '@/components/metrics'
import { Publish } from '@/components/publish'
import { DocumentEditor } from '@/components/catalog-settings'
import { EmptyState } from '@/components/ui'
import { useHub } from '@/lib/data'

export default function Admin() {
  const [periodSlot, setPeriodSlot] = useState<HTMLDivElement | null>(null)
  const { me } = useHub()
  if (!me.permissions.includes('overview.view')) redirect(crmHome(me))
  return (
    <main className="page crm-overview">
      <Heading tools={false} title="ХАБ CRM">
        <div className="crm-actions">
          {me.canEditDocuments && <><DocumentEditor id="about"/><DocumentEditor id="privacy"/></>}
          <Publish disabled={!me.permissions.includes('broadcasts.send')} />
        </div>
        <div className="crm-period" ref={setPeriodSlot} />
      </Heading>
      {me.permissions.length ? <Metrics periodSlot={periodSlot} /> : <EmptyState art="access" title="Нет доступа" />}
    </main>
  )
}
