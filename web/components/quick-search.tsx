'use client'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, BookOpen, CornerDownLeft, FileText, Info, Layers3, LayoutDashboard, LibraryBig, Search, SearchX, UserRound, UsersRound, X } from 'lucide-react'
import { api } from '@/lib/api'
import { useHub, useData, useProducts } from '@/lib/data'
import { articles, type Summary } from '@/app/guide/articles'
import { nav } from './menu-items'
import { visibleCrmGroups } from './crm-items'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import type { Team } from '@/lib/types'
import type { Library } from './content-library'

const normalize = (s: string) => s.toLowerCase().replace(/ё/g, 'е').trim().replace(/\s+/g, ' ')
const en = "qwertyuiop[]asdfghjkl;'zxcvbnm,."
const ru = 'йцукенгшщзхъфывапролджэячсмитьбю'

function searchTerms(text: string) {
  const query = normalize(text)
  if (!query) return []
  const [from, to] = /[а-я]/.test(query) ? [ru, en] : [en, ru]
  const alternate = Array.from(query, letter => to[from.indexOf(letter)] ?? letter).join('')
  return [...new Set([query, alternate])].map(variant => variant.split(' '))
}

const aliases: Record<string, string> = {
  '/library': 'паки избранное загрузка недавние видео футажи',
  '/payments': 'оплата чеки покупки',
  '/support': 'помощь написать обращение связаться',
  '/subscriptions': 'продление доступ',
  '/catalog': 'купить цены тарифы',
  '/profile': 'оформление настройки тема цвет фон снег',
}

const sections = new Map<string, typeof Search>(nav.map(([url, , icon]) => [url, icon]))
sections.set('/profile', UserRound)
sections.set('/about', Info)
const icons = { 'Раздел': Layers3, 'Пак': LibraryBig, 'Подписка': Layers3, 'Инструкция': BookOpen,
  'Документ': FileText, 'Команда': UsersRound, CRM: LayoutDashboard }
type Kind = keyof typeof icons
const titles: Record<Kind, string> = { 'Раздел': 'Разделы', 'Пак': 'Паки', 'Подписка': 'Подписки',
  'Инструкция': 'Инструкции', 'Документ': 'Документы', 'Команда': 'Команды', CRM: 'Админка' }

export default function QuickSearch({ close }: { close: () => void }) {
  const { me, team } = useHub()
  const teams = useData<Team[]>('/api/teams', 10000)
  const products = useProducts()
  const guides = useData<Summary[]>('/api/guides', 60000)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [value, setValue] = useState('')
  const [term, setTerm] = useState('')
  const [index, highlight] = useState(0)
  const text = value.trim()
  useEffect(() => {
    const timer = setTimeout(() => setTerm(text), 250)
    return () => clearTimeout(timer)
  }, [text])
  const searchPacks = !!me.libraryVisible && text.length >= 2
  const packs = useQuery({
    queryKey: ['quick-packs', me.telegramId, team?.id, term],
    enabled: searchPacks && term === text,
    queryFn: ({ signal }) => api<Library>('/api/library?page=0&q=' + encodeURIComponent(term) + '&teamId=' + (team?.id ?? ''), { signal }),
    staleTime: 0, gcTime: 0, retry: false, refetchInterval: false,
  })
  const results: { title: string; href: string; type: Kind }[] = []
  const terms = searchTerms(text)
  function add(type: Kind, title: string, href: string, description = '') {
    const haystack = normalize([title, description, aliases[href]].join(' '))
    const compact = haystack.replaceAll(' ', '')
    if (!text || terms.some(words => words.every(word => compact.includes(word))))
      results.push({ type, title, href })
  }
  for (const [href, title] of nav) add('Раздел', title, href)
  if (text) add('Раздел', 'О сервисе', '/about')
  add('Раздел', 'Профиль', '/profile')
  if (text) {
    for (const t of teams.data ?? []) add('Команда', t.name, '/teams/' + t.id)
    for (const p of products.data ?? []) add('Подписка', p.name, p.id === 'other' ? '/support' : '/catalog/' + p.id)
    if (searchPacks && term === text && !packs.data?.hidden) for (const pack of packs.data?.packs ?? [])
      results.push({ type: 'Пак', title: pack.title, href: '/library?pack=' + pack.id })
    const topics = new Map(articles.map(a => [a.slug, { title: a.title, description: a.description }]))
    for (const a of guides.data ?? []) topics.set(a.slug, a)
    for (const [slug, a] of topics) add('Инструкция', a.title, '/guide/' + slug, a.description)
    add('Документ', 'Политика конфиденциальности', '/privacy')
    if (me.permissions.length) {
      for (const group of visibleCrmGroups(me))
        for (const [href, title] of group.items) add('CRM', title, href, 'CRM')
      add('CRM', 'Роли и доступ', '/admin/admins')
    }
  }
  const active = Math.min(index, results.length - 1)
  useEffect(() => {
    list.current?.scrollTo({ top: 0, behavior: 'instant' })
  }, [text])
  const searching = searchPacks && (term !== text || packs.isFetching)
  return <Dialog open onOpenChange={open => { if (!open) close() }}>
    <DialogContent showCloseButton={false} className="quick-search" aria-describedby={undefined}>
      <DialogTitle className="sr-only">Поиск по ХАБу</DialogTitle>
      <div className="quick-field">
        <Search size={21} />
        <input ref={input} autoFocus autoComplete="off" aria-label="Поиск по ХАБу" placeholder="Поиск по ХАБу"
        maxLength={200} value={value} onChange={e => { setValue(e.target.value); highlight(0) }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || !results.length) return
          if (e.key === 'Enter') document.getElementById('quick-' + active)?.click()
          if (!['ArrowDown', 'ArrowUp'].includes(e.key)) return
          e.preventDefault()
          const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
          highlight(next)
          document.getElementById('quick-' + next)?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
        }} />
        <button type="button" aria-label={value ? 'Очистить поиск' : 'Закрыть поиск'} onClick={() => {
          if (!value) return close()
          setValue(''); highlight(0); input.current?.focus()
        }}><X size={18}/></button>
      </div>
      <div className="quick-results" ref={list}>
        {results.map(({ type, title, href }, i) => {
          const Icon = type === 'Раздел' ? sections.get(href) ?? icons[type] : icons[type]
          return <div key={type + href}>
            {results[i - 1]?.type !== type && <h3>{titles[type]}</h3>}
            <Link id={'quick-' + i} href={href} prefetch={false} onNavigate={close}
              data-active={active === i} aria-label={title + ', ' + type}
              onFocus={() => highlight(i)} onMouseEnter={() => highlight(i)}>
              <Icon size={18}/><span>{title}</span>
              {i === active && <CornerDownLeft size={16} aria-hidden/>}
            </Link>
          </div>
        })}
        {searching ? <p role="status">Ищем паки…</p> : !results.length &&
          <div className="quick-empty" role="status"><SearchX size={28}/><strong>Ничего не нашли</strong>
            <span>Попробуй другое название или часть слова</span></div>}
        {searchPacks && term === text && packs.isError && <p>Поиск паков временно недоступен</p>}
      </div>
      <footer aria-hidden="true">
        <span><kbd><ArrowUp size={12}/></kbd><kbd><ArrowDown size={12}/></kbd>Выбрать</span>
        <span><kbd>Enter</kbd>Открыть</span><span><kbd>Esc</kbd>Закрыть</span>
      </footer>
    </DialogContent>
  </Dialog>
}
