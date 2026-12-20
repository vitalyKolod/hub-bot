'use client'
import { UserRoundPlus } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { CreateTeam } from '@/components/create-team'
import { Heading } from '@/components/dashboard'
import { TeamCard } from '@/components/team-card'
import { useHub, useAction } from '@/lib/data'
export default function Teams() {
  const { teams, select, me } = useHub()
  const router = useRouter()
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
      <div className="grid2 team-actions">
        <CreateTeam />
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
          <h2><UserRoundPlus />Вступить по приглашению</h2>
          <label className="field">
            <span>Ссылка или код приглашения</span>
            <Input
              placeholder="Ссылка или код"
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
      <section className="card panel">
        <h2>Команды · {teams.length}</h2>
        <div className="rows">
          {teams.map((t) => (
            <TeamCard key={t.id} team={t} />
          ))}
          {!teams.length && <p className="muted">Создай команду или введи код от администратора команды.</p>}
        </div>
      </section>
    </main>
  )
}
