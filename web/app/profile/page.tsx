'use client'
import { Appearance } from '@/components/appearance'
import { UserAvatar } from '@/components/user-avatar'
import { InstallApp, DeviceNotices } from '@/components/device-notices'
import { Logout } from '@/components/login'
import { Input } from '@/components/ui/input'
import { UserRound, PanelsTopLeft, ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { Heading } from '@/components/dashboard'
import { useAction, useHub } from '@/lib/data'
import { useToast } from '@/components/toast'
export default function Profile() {
  const { me, teams } = useHub(),
    toast = useToast()
  const action = useAction(() => toast('Данные профиля обновлены'))
  return (
    <main className="page">
      <Heading title="Профиль" tools={false} />
      <div className="profile-grid">
        <section className="card panel text-center">
          <UserAvatar size="big" />
          <h2 className="justify-center mt-4">{me.fio}</h2>
          <p className="muted mt-2">{me.username ? '@' + me.username : 'Telegram'}</p>
          <div className="row mt-3 between">
            <span>Команды</span>
            <strong>{teams.length}</strong>
          </div>
          <Link className="menu-settings" href="/profile/menu"><PanelsTopLeft size={20} />Настроить меню<ChevronRight size={17} /></Link>
          <InstallApp />
          <DeviceNotices />
          <Logout />
        </section>
        <div className="stack">
          <form
            className="card panel stack"
            key={JSON.stringify([me.fio, me.city, me.church])}
            onSubmit={(e) => {
              e.preventDefault()
              action.mutate({ path: '/api/me', body: Object.fromEntries(new FormData(e.currentTarget)) })
            }}
          >
            <h2>
              <UserRound />О тебе
            </h2>
            {(
              [
                ['fio', 'Имя и фамилия'],
                ['city', 'Город'],
                ['church', 'Церковь'],
              ] as const
            ).map(([field, label]) => (
              <label key={field} className="field">
                <span>{label}</span>
                <Input name={field} defaultValue={me[field] || ''} required maxLength={100} />
              </label>
            ))}
            <button className="accent-button justify-self-end" disabled={action.isPending}>
              Сохранить
            </button>
          </form>
          <Appearance />
        </div>
      </div>
    </main>
  )
}
