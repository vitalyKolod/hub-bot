'use client'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronRight, Search } from 'lucide-react'
import { post, useHub } from '@/lib/data'
import { api } from '@/lib/api'
import { Input } from './ui/input'
import { UserAvatar } from './user-avatar'

export type Person = { telegramId: number; fio?: string; username?: string }
type Results = { items: Person[] }

export function PersonCard({ person }: { person: Person }) {
  const name = person.fio || person.username || 'Участник ХАБ'
  return <span className="person-card">
    <UserAvatar id={person.telegramId} name={name} />
    <span className="person-info">
      <strong>{name}</strong>
      <span>{person.username && <span>@{person.username}</span>}<small>ID {person.telegramId}</small></span>
    </span>
  </span>
}

export function PersonPicker({ teamId, busy, label, onConfirm }: {
  teamId?: string
  busy: boolean
  label: string
  onConfirm?: (id: number) => void
}) {
  const { me } = useHub()
  const [value, setValue] = useState('')
  const [term, setTerm] = useState('')
  const [chosen, select] = useState<Person>()
  const query = value.trim().replace(/^@/, '').trim()
  useEffect(() => {
    const timer = setTimeout(() => setTerm(query), 300)
    return () => clearTimeout(timer)
  }, [query])
  const ready = query.length >= (teamId ? 2 : 1)
  const result = useQuery({
    queryKey: ['people', me.telegramId, teamId, term],
    enabled: !chosen && ready && query === term,
    queryFn: () => teamId
      ? post<Results>('/api/teams/' + teamId + '/invites', { action: 'search', query: term })
      : api<Results>('/api/admin/directory?kind=candidates&q=' + encodeURIComponent(term)),
    staleTime: 15000, retry: false, refetchOnWindowFocus: false,
  })
  return <div className="person-picker">
    {chosen ? <>
      <input type="hidden" name="text" value={chosen.telegramId} />
      <div className="person-selected"><PersonCard person={chosen} /><Check size={18} /></div>
      <button type="button" className="textlink" disabled={busy} onClick={() => select(undefined)}>Выбрать другого</button>
    </> : <>
      <label className="person-query">
        <Search size={18} />
        <Input aria-label="Ник, имя или Telegram ID" placeholder="Имя, @ник или Telegram ID" autoComplete="off"
          value={value} maxLength={80} onChange={e => setValue(e.target.value)} />
      </label>
      <div role="status" className="person-results">
        {!ready ? 'Введи ' + (teamId ? 'минимум два символа' : 'имя, ник или ID') :
          query !== term || result.isLoading ? 'Ищем…' : result.error ? result.error.message :
          !result.data?.items.length ? 'Никого не нашли. Проверь имя или укажи точный Telegram ID.' :
          result.data.items.map(person => <button key={person.telegramId} type="button" onClick={() => select(person)}>
            <PersonCard person={person} /><ChevronRight size={17} />
          </button>)}
      </div>
    </>}
    <button className="accent-button" type={onConfirm ? 'button' : 'submit'} disabled={busy || !chosen}
      onClick={() => chosen && onConfirm?.(chosen.telegramId)}>{label}</button>
  </div>
}
