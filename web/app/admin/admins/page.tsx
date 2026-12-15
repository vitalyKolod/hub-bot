'use client'
import { Heading } from '@/components/dashboard'
import { CopyId } from '@/components/flow'
import { ManagementPage } from '@/components/management-page'
import { UserAvatar } from '@/components/user-avatar'
import { useHub } from '@/lib/data'

export default function Page() {
  const { me } = useHub()
  if (me.permissions.includes('admins.view'))
    return <ManagementPage entry="admins" title="Администраторы" />

  return (
    <main className="page">
      <Heading title="Мой доступ в CRM" tools={false} />
      <section className="card panel stack">
        <div className="flex items-center gap-2"><UserAvatar /><strong>{me.fio || me.username}</strong></div>
        <CopyId value={String(me.telegramId)} />
        <p className="muted">
          У тебя нет доступа к списку администраторов. Чтобы изменить права, обратись к суперадмину.
        </p>
      </section>
    </main>
  )
}
