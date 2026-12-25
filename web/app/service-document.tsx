'use client'

import { useData } from '@/lib/data'
import Link from 'next/link'
import { ArrowLeft, ChevronDown, List, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './guide/guide.css'
import './service-document.css'

function Contents({ sections }: { sections: { id: string; heading: string }[] }) {
  const nav = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [current, setCurrent] = useState(sections[0].id)
  const [open, setOpen] = useState(false)
  const active = sections.find(section => section.id === current) ?? sections[0]

  useEffect(() => {
    const targets = sections.map(({ id }) => document.getElementById(id)!)
    let frame = 0
    function update() {
      frame = 0
      const root = document.documentElement
      const atEnd = window.scrollY > 0 && window.scrollY + root.clientHeight >= root.scrollHeight - 2
      // Account for the document scroll padding and the section's scroll margin.
      const line = Math.max(108, root.clientHeight * 0.22)
      let index = targets.length - 1
      if (!atEnd) {
        let start = 0
        while (start < index) {
          const mid = Math.ceil((start + index) / 2)
          if (targets[mid].getBoundingClientRect().top <= line) start = mid
          else index = mid - 1
        }
      }
      setCurrent(targets[index].id)
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update)
    }
    const observer = new ResizeObserver(schedule)
    observer.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      cancelAnimationFrame(frame)
    }
  }, [sections])

  useEffect(() => {
    const box = list.current
    const item = box?.querySelector<HTMLElement>('[aria-current]')
    if (!box || !item || !box.clientHeight) return
    const top = item.offsetTop
    if (top < box.scrollTop || top + item.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTo({ top: top - (box.clientHeight - item.offsetHeight) / 2, behavior: open ? 'instant' : 'auto' })
    }
  }, [active.id, open, sections])

  useEffect(() => {
    if (!open) return
    function dismiss(event: Event) {
      if (event.target instanceof Node && !nav.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  return <nav className="document-nav" ref={nav} aria-label="Содержание" onKeyDown={event => {
    if (open && event.key === 'Escape') {
      setOpen(false)
      toggle.current?.focus({ preventScroll: true })
    }
  }}>
    <strong>Содержание</strong>
    <button type="button" ref={toggle} aria-expanded={open} aria-controls="document-links"
      onClick={() => setOpen(!open)}>
      <List size={20} /><span><small>Содержание</small>{active.heading}</span><ChevronDown size={18} />
    </button>
    <div id="document-links" ref={list}>
      {sections.map(({ id, heading }) => <a key={id} href={'#' + id}
        aria-current={id === active.id ? 'location' : undefined}
        onClick={() => setOpen(false)}>{heading}</a>)}
    </div>
  </nav>
}

function Block({ text }: { text: string }) {
  if (text.startsWith('### ')) return <h3>{text.slice(4)}</h3>
  if (text.startsWith('- ')) return <ul>{text.split('\n').map((line, i) => <li key={i}>{line.slice(2)}</li>)}</ul>
  return <p>{text}</p>
}

export function ServiceDocument({ text: fallback, id }: { text: string; id: 'about' | 'privacy' }) {
  const { data } = useData<string | null>('/api/documents/' + id, 300000)
  const text = data ?? fallback
  const [query, setQuery] = useState('')
  const [header, ...parts] = text.split('\n## ')
  const [title, ...edition] = header.slice(2).trim().split(/\n+/)
  const sections = parts.map((part, i) => {
    const [heading, ...blocks] = part.trim().split(/\n{2,}/)
    return { heading, blocks, id: 'part-' + (i + 1), content: part.toLowerCase() }
  }).filter(section => section.content.includes(query.trim().toLowerCase()))
  const back = <Link className="backlink" href="/"><ArrowLeft size={17} />На главную</Link>
  return <main className="page reader service-document" lang="ru">
    {back}
    <h1>{title}</h1>
    <p>{edition.join(' · ')}</p>
    <label className="document-search">
      <Search size={18} />
      <input type="search" placeholder="Поиск по документу" aria-label="Поиск по документу"
        value={query} onChange={event => setQuery(event.target.value)} />
    </label>
    {!sections.length ? <p>Разделов не найдено. <button className="textlink" onClick={() => setQuery('')}>Сбросить поиск</button></p> :
      <div className="reading-grid">
        <Contents sections={sections} />
        <article className="card panel">
          {sections.map(section => <section id={section.id} key={section.id}>
            <h2>{section.heading}</h2>
            {section.blocks.map((block, i) => <Block key={i} text={block} />)}
          </section>)}
          <footer>{back}<Link className="textlink" href="/support">Связаться с поддержкой</Link></footer>
        </article>
      </div>}
  </main>
}
