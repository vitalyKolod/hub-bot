'use client'

import Link from 'next/link'
import { ArrowLeft, ChevronDown, List, Search } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import './guide/guide.css'
import './service-document.css'

function Block({ text }: { text: string }) {
  if (text.startsWith('### ')) return <h3>{text.slice(4)}</h3>
  if (text.startsWith('- ')) return <ul>{text.split('\n').map((line, i) => <li key={i}>{line.slice(2)}</li>)}</ul>
  return <p>{text}</p>
}

export function ServiceDocument({ text }: { text: string }) {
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

function Contents({ sections }: { sections: { id: string; heading: string }[] }) {
  const nav = useRef<HTMLElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState(sections[0].id)
  const active = sections.find(section => section.id === current) ?? sections[0]

  useEffect(() => {
    const targets = sections.map(section => document.getElementById(section.id))
    function track() {
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
      let index = 0
      while (index + 1 < targets.length && (bottom || targets[index + 1]!.getBoundingClientRect().top <= 120)) index++
      setCurrent(sections[index].id)
    }
    track()
    window.addEventListener('scroll', track, { passive: true })
    window.addEventListener('resize', track)
    return () => {
      window.removeEventListener('scroll', track)
      window.removeEventListener('resize', track)
    }
  }, [sections])

  useEffect(() => {
    const box = list.current
    const link = box?.querySelector<HTMLElement>('[aria-current]')
    if (!box || !link || !box.clientHeight) return
    const top = link.offsetTop - box.scrollTop
    if (top < 0 || top + link.offsetHeight > box.clientHeight)
      box.scrollTop = link.offsetTop - (box.clientHeight - link.offsetHeight) / 2
  }, [active.id, open])

  useEffect(() => {
    if (!open) return
    function outside(event: Event) {
      if (!nav.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  return <nav className="contents" ref={nav} aria-label="Содержание" onKeyDown={event => {
    if (open && event.key === 'Escape') {
      setOpen(false)
      toggle.current?.focus()
    }
  }}>
    <strong><List size={18} />Содержание</strong>
    <button ref={toggle} aria-expanded={open} aria-controls="document-sections" onClick={() => setOpen(!open)}>
      <List size={19} />
      <span>Содержание<small>{active.heading}</small></span>
      <ChevronDown size={18} />
    </button>
    <div id="document-sections" ref={list}>
      {sections.map(({ id, heading }) =>
        <a key={id} href={'#' + id} aria-current={id === active.id ? 'location' : undefined}
          onClick={() => setOpen(false)}>
          <span>{id.slice(5).padStart(2, '0')}</span>
          {heading.replace(/^\d+\.\s*/, '')}
        </a>)}
    </div>
  </nav>
}
