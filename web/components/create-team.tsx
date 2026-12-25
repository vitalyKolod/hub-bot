'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { useToast } from './toast'
import { Plus, UsersRound } from 'lucide-react'
import { useAction, useHub } from '@/lib/data'
import { Input } from '@/components/ui/input'
import './create-team.css'

export function CreateTeam({ compact = false }: { compact?: boolean }) {
  const { teams, select, me } = useHub()
  const toast = useToast()
  const router = useRouter()
  const [name, setName] = useState('')
  const save = useAction<{ id: string }>(({ id }) => {
    toast('Команда создана', 'accepted')
    setName('')
    select(id)
    router.push('/teams/' + id)
  })
  return (
    <form id="team-create" className={compact ? 'card panel create-team' : 'card panel stack'}
      onSubmit={event => {
        event.preventDefault()
        if (!save.isPending)
          save.mutate({ path: '/api/teams', body: { name: name.trim() } })
      }}>
      <div>
        <h2><UsersRound size={18} />Новая команда</h2>
        {compact && <Link className="textlink" href="/teams">Все команды</Link>}
      </div>
      <label className="field">
        <span className={compact ? 'sr-only' : undefined}>Название команды</span>
        <Input value={name} onChange={event => setName(event.target.value)} name="name"
          disabled={save.isPending} required minLength={3} maxLength={50} placeholder="Название команды" />
      </label>
      {!compact && !teams.length && me.suggestedTeamName && (
        <button type="button" className="secondary-button" disabled={save.isPending}
          onClick={() => setName(me.suggestedTeamName)}>
          Сгенерировать название команды
        </button>
      )}
      <button className="accent-button" disabled={save.isPending}>
        <Plus size={17} />
        {save.isPending ? 'Создаём…' : 'Создать команду'}
      </button>
    </form>
  )
}
