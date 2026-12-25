'use client'
import Link from 'next/link'
import { BookOpen, ChevronRight, Palette, PanelsTopLeft, ShieldCheck } from 'lucide-react'
import { Appearance } from '@/components/appearance'
import { Heading } from '@/components/dashboard'
import { CopyId, FlowButton } from '@/components/flow'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useHub } from '@/lib/data'
import { teamRoles } from '@/lib/team-roles'
import type { CrmRole } from '@/lib/types'

function RoleGuide({ roles }: { roles: CrmRole[] }) {
  const { me } = useHub()
  return (
    <Dialog>
      <DialogTrigger className="menu-settings">
        <BookOpen size={19} />Все роли<ChevronRight size={16} />
      </DialogTrigger>
      <DialogContent className="role-guide" aria-describedby={undefined}>
        <DialogTitle>Роли и возможности</DialogTitle>
        <div className="role-scroll">
          <h3>Управление</h3>
          <dl>
            {roles.map(role => (
              <div key={role.label}>
                <dt>{role.label}{role.label === me.crmRole?.label && <span className="staff-self">Вы</span>}</dt>
                <dd>{role.description}
                  {!!role.extra.length && <small>Суперадмин может подключить · {role.extra.join(', ')}</small>}
                </dd>
              </div>
            ))}
          </dl>
          <h3>Пользователи</h3>
          <p>Роль действует в конкретной команде и не даёт доступа к CRM.</p>
          <dl>
            {Object.values(teamRoles).map(role => (
              <div key={role.label}><dt>{role.label}</dt><dd>{role.description}</dd></div>
            ))}
          </dl>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export default function Page() {
  const { me } = useHub()
  const list = me.permissions.includes('admins.view')
  const role = me.crmRole
  return (
    <main className="page">
      <Heading title={list ? 'Роли и доступ' : 'Мой доступ в CRM'} tools={false} />
      <div className="stack admin-settings">
        <section className="card panel access-profile">
          {role && <div className="role-identity">
            <ShieldCheck size={22} />
            <div>
              <small>Моя роль</small>
              <strong>{role.label}<span className="staff-self">Вы</span></strong>
              <p>{role.description}</p>
              {!!role.extra.length && <p>Подключено дополнительно · {role.extra.join(', ')}</p>}
              {!list && <CopyId value={String(me.telegramId)} />}
            </div>
          </div>}
          <div className="access-links">
            {me.roleGuide && <RoleGuide roles={me.roleGuide} />}
            <Link className="menu-settings" href="/admin/admins/menu">
              <PanelsTopLeft size={19} />Настроить меню<ChevronRight size={16} />
            </Link>
            <Dialog>
              <DialogTrigger className="menu-settings">
                <Palette size={19} />Оформление<ChevronRight size={16} />
              </DialogTrigger>
              <DialogContent className="crm-appearance" aria-describedby="crm-appearance-note">
                <DialogTitle>Оформление админки</DialogTitle>
                <p id="crm-appearance-note" className="muted text-sm">
                  Изменения сохраняются в этом браузере. В личном кабинете останется своё оформление.
                </p>
                <Appearance />
              </DialogContent>
            </Dialog>
          </div>
        </section>
        {list && <FlowButton entry="admins" label="Администраторы" inline />}
      </div>
    </main>
  )
}
