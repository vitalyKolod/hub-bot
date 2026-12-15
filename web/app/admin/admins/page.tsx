'use client'
import { Heading } from '@/components/dashboard'
import { CopyId, FlowButton } from '@/components/flow'
import Link from 'next/link'
import { ChevronRight, PanelsTopLeft } from 'lucide-react'
import { UserAvatar } from '@/components/user-avatar'
import { useHub } from '@/lib/data'

export default function Page() {
  const { me } = useHub()
  const list = me.permissions.includes('admins.view')
  return (
    <main className="page">
      <Heading title={list ? 'Администраторы' : 'Мой доступ в CRM'} tools={false} />
      <div className="stack admin-settings">
        <Link className="menu-settings" href="/admin/admins/menu">
          <PanelsTopLeft size={20} />Настроить меню<ChevronRight size={17} />
        </Link>
        {list ? <FlowButton entry="admins" label="Администраторы" inline /> : (
          <section className="card panel stack">
            <div className="flex items-center gap-2"><UserAvatar /><strong>{me.fio || me.username}</strong></div>
            <CopyId value={String(me.telegramId)} />
            <p className="muted">
              У тебя нет доступа к списку администраторов. Чтобы изменить права, обратись к суперадмину.
            </p>
          </section>
        )}
      </div>
    </main>
  )
}
