'use client'
import { SnowSwitch } from './winter'
import Link from 'next/link'
import { useParams, usePathname, useSearchParams } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { recordParent } from '@/lib/support-navigation'
import { FlowButton } from './flow'
import { Inbox } from './inbox'

export function RecordPage() {
  const { id, product } = useParams<{ id: string; product?: string }>()
  const user = usePathname().startsWith('/admin/users/')
  const params = new URLSearchParams(useSearchParams())
  const origin = params.get('from') || ''
  const profile = params.get('profile') || ''
  const team = params.get('team') || ''
  params.delete('team')
  const parent = recordParent(origin)
  const context = params.size ? '?' + params.toString() : ''
  const back = product ? '/admin/teams/' + encodeURIComponent(id) + context
    : user && /^[a-f0-9]{24}$/.test(team) ? '/admin/teams/' + team + context
    : !user && /^\d+$/.test(profile) ? '/admin/users/' + profile + (parent ? '?from=' + encodeURIComponent(parent) : '')
    : parent || (user ? '/admin/users' : '/admin/teams')
  const label = back.startsWith('/admin/teams/') || back.startsWith('/teams/') ? 'К команде' : back.startsWith('/admin/users/') ? 'К профилю'
    : parent.startsWith('/admin/review?') ? 'К проверкам' : parent === '/admin' ? 'В CRM' : parent.endsWith('/logs') ? 'К логам' : parent.endsWith('/payments') ? 'К платежам'
    : parent === '/admin/support' ? 'К обращениям' : parent.includes('/support/') ? 'К обращению' : user ? 'К пользователям' : 'К командам'
  const title = user ? 'Профиль' : product ? 'Настройки подписки' : 'Команда'
  return <main className="page record-page">
    <div className="between">
      <Link className="backlink" href={back}><ArrowLeft size={16} />{label}</Link>
      <div className="desktop-tools toolbar"><SnowSwitch /><Inbox /></div>
    </div>
    <h1 className="sr-only">{title}</h1>
    <FlowButton inline context={context} key={id + ':' + product} entry={user ? 'userCard' : 'teamCard'} label={title} teamId={id} product={product} />
  </main>
}
