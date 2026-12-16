'use client'
import { Send } from 'lucide-react'
import { Heading } from '@/components/dashboard'
import { FlowButton } from '@/components/flow'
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
          <FlowButton
            disabled={!me.permissions.includes('broadcasts.send')}
            entry="broadcast"
            label="Рассылка в Telegram"
            trigger={
              <button className="secondary-button">
                <Send size={18} />
                Рассылка в Telegram
              </button>
            }
          />
        </div>
      </Heading>
      {me.permissions.length ? <Metrics /> : <EmptyState title="Нет доступа" />}
    </main>
  )
}
