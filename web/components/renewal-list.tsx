import { useState } from 'react'
import { SearchBox } from './controls'

export type RenewalGroup = { title: string; rows: string[] }

export function RenewalList({ groups }: { groups: RenewalGroup[] }) {
  const [query, setQuery] = useState('')
  const term = query.trim()
  const match = term ? new RegExp('(' + term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'iu') : null
  const visible = match ? groups.map(group => ({
    ...group, rows: group.rows.filter(row => match.test(row)),
  })).filter(group => group.rows.length) : groups
  const count = visible.reduce((n, group) => n + group.rows.length, 0)
  return <section className="renewal-list" aria-label="Устройства по статусам">
    <SearchBox value={query} change={setQuery} label="Устройство, команда, имя или ID"/>
    <div role="status" className="muted text-sm">
      {match && (count ? 'Найдено устройств · ' + count : 'Ничего не найдено. Проверь запрос или очисти поиск.')}
    </div>
    {visible.map(({ title, rows }) => <div key={title}>
      <strong>{title}</strong>
      {rows.length ? <ul>
        {rows.map((row, i) => <li key={i}>{match ? row.split(match).map((part, index) =>
          index % 2 ? <mark key={index}>{part}</mark> : part) : row}</li>)}
      </ul> : <span className="muted"> —</span>}
    </div>)}
  </section>
}
