'use client'
import { Logout } from '@/components/login'
import { Input } from '@/components/ui/input'
import { Check, UserRound } from 'lucide-react'
import { Heading } from '@/components/dashboard'
import { useAction, useHub, initials } from '@/lib/data'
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
          <div className="avatar big">{initials(me.fio || me.username || 'H')}</div>
          <h2 className="justify-center mt-4">{me.fio}</h2>
          <p className="muted mt-2">{me.username ? '@' + me.username : 'Telegram'}</p>
          <div className="row mt-6 between border-t border-white/10">
            <span>Команды</span>
            <strong>{teams.length}</strong>
          </div>
          {me.browserSession && <Logout/>}
        </section>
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
            <Check size={18} />
            Сохранить
          </button>
        </form>
      </div>
    </main>
  )
}
