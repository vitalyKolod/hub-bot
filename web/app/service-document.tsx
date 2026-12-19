'use client'

import Link from 'next/link'
import { ArrowLeft, Search } from 'lucide-react'
import { useState } from 'react'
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
        <nav aria-label="Содержание">
          <strong>Содержание</strong>
          {sections.map(section => <a key={section.id} href={'#' + section.id}>{section.heading}</a>)}
        </nav>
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
