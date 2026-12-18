'use client'
import { Input } from '@/components/ui/input'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus } from 'lucide-react'
import { Heading } from '@/components/dashboard'
import { TeamCard } from '@/components/team-card'
import { useHub, useAction } from '@/lib/data'
export default function Teams() {
  const { teams, select, me } = useHub(),
    router = useRouter()
  const [name, setName] = useState('')
  const [code, setCode] = useState(me.pendingInviteCode || ''),
    [invite, setInvite] = useState('')
  const save = useAction<{ id?: string; name?: string }>((result) => {
    if (result.id) {
      select(result.id)
      router.push('/teams/' + result.id)
    } else setInvite(result.name || '')
  })
  return (
    <main className="page team-forms">
      <Heading tools={false} title="Мои команды" />
      <div className="grid2">
        <section className="card panel">
          <h2>Команды · {teams.length}</h2>
          <div className="rows">
            {teams.map((t) => (
              <TeamCard key={t.id} team={t} />
            ))}
            {!teams.length && <p className="muted">Создай команду или введи код от администратора команды.</p>}
          </div>
        </section>
        <div className="stack">
          <form id="team-create"
            className="card panel stack"
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate({ path: '/api/teams', body: { name: name.trim() } })
            }}
          >
            <h2>Новая команда</h2>
            <label className="field">
              <span>Название</span>
              <Input value={name} onChange={event => setName(event.target.value)} name="name" required minLength={3} maxLength={50} placeholder="Название команды" />
            </label>
            {!teams.length && me.suggestedTeamName && (
              <button type="button" className="secondary-button" disabled={save.isPending}
                onClick={() => setName(me.suggestedTeamName)}>
                Сгенерировать название команды
              </button>
            )}
            <button className="accent-button" disabled={save.isPending}>
              <Plus size={17} />
              Создать команду
            </button>
          </form>
          <form id="team-join"
            className="card panel stack"
            onSubmit={(e) => {
              e.preventDefault()
              save.mutate({
                path: '/api/invite',
                body: { code: code.trim().split('join_').pop(), accept: !!invite },
              })
            }}
          >
            <h2>Вступить по приглашению</h2>
            <p className="muted text-sm">
              Уже вступил через бота? Команда появится в списке автоматически. Введи приглашение только для
              первого вступления.
            </p>
            <label className="field">
              <span>Ссылка или код от администратора команды</span>
              <Input
                required
                value={code}
                onChange={(e) => {
                  setCode(e.target.value)
                  setInvite('')
                }}
              />
            </label>
            {invite && <p>Принять приглашение в «{invite}»?</p>}
            <button disabled={save.isPending} className="secondary-button">
              {invite ? 'Вступить' : 'Проверить приглашение'}
            </button>
            {invite && (
              <button
                type="button"
                onClick={() => {
                  setCode('')
                  setInvite('')
                }}
              >
                Отмена
              </button>
            )}
          </form>
        </div>
      </div>
    </main>
  )
}
