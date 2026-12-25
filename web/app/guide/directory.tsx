'use client'
import { useState } from 'react'
import Link from 'next/link'
import { ChevronRight, LogIn, UsersRound, Layers, Monitor, LibraryBig, Wallet, Headphones, FileText, LockKeyhole, PlayCircle, PencilLine, Plus } from 'lucide-react'
import { Heading } from '@/components/dashboard'
import { SearchBox } from '@/components/controls'
import { ErrorState, PageSkeleton } from '@/components/ui'
import { useData } from '@/lib/data'
import type { MessageNode } from '@/lib/announcement'
import { articles, type Summary } from './articles'
import './guide.css'

const icons: Record<string, typeof LogIn> = { start: LogIn, teams: UsersRound, subscriptions: Layers, propresenter: Monitor,
  content: LibraryBig, payment: Wallet, support: Headphones, terms: FileText, privacy: LockKeyhole, learning: PlayCircle }
const extra = [
  { slug: 'privacy', title: 'Политика конфиденциальности', description: 'Персональные данные и их защита', body: 'удаление аккаунта' },
  { slug: 'learning', title: 'Видеоуроки', description: 'Раздел в разработке', body: 'обучение' },
]
function plain(nodes: MessageNode[]): string {
  return nodes.map(n => typeof n === 'string' ? n : n.tag === 'photo' ? n.caption : plain(n.children)).join(' ')
}
const defaults = articles.map(({ title, description, slug, sections }) => ({
  title, description, slug, body: sections.flatMap(s => [s.title, plain(s.message)]).join(' '),
}))
const normalize = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/про\s?презентер/g, 'propresenter').replace(/\s/g, '')

export function Directory({ edit }: { edit?: (slug: string) => void }) {
  const [query, search] = useState('')
  const saved = useData<Summary[]>('/api/guides', 60000)
  const topics = new Map(defaults.map(a => [a.slug, a]))
  for (const article of saved.data ?? []) topics.set(article.slug, article)
  const words = query.trim().split(/\s+/).map(normalize)
  const results = [...topics.values(), ...(edit ? [] : extra)].filter(t => {
    const text = normalize([t.title, t.description, t.body].join(' '))
    return words.every(w => text.includes(w))
  })
  return (
    <main className="page">
      <Heading tools={false} title="Инструкции">
        {edit && <button className="accent-button" onClick={() => edit('')}><Plus size={17} />Новая инструкция</button>}
      </Heading>
      <section className="card panel handbook">
        <SearchBox value={query} change={search} label="Поиск по инструкциям" />
        {saved.isError && <ErrorState retry={saved.refetch} message={saved.error.message} />}
        {saved.isLoading ? <PageSkeleton rows /> : <nav aria-label="Темы инструкций">
          {results.map(({ slug, title, description }) => {
            const Icon = icons[slug] ?? FileText
            const row = <>
              <span><Icon size={20} /></span>
              <span className="topic-title"><strong>{title}</strong><small>{description}</small></span>
              {edit ? <PencilLine size={17} /> : <ChevronRight size={18} />}
            </>
            return edit ? <button key={slug} onClick={() => edit(slug)}>{row}</button>
              : <Link key={slug} href={extra.some(a => a.slug === slug) ? '/' + slug : '/guide/' + slug}>{row}</Link>
          })}
        </nav>}
        {!results.length && !saved.isLoading && <p role="status">Ничего не нашли. Попробуй другое слово.</p>}
        {!edit && <Link className="textlink" href="/support">Написать в поддержку</Link>}
      </section>
    </main>
  )
}
