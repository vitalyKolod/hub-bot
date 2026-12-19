import Link from 'next/link'
import { GuideBody } from './guide-body'
import { ArrowLeft } from 'lucide-react'
import type { Article } from './articles'
import './guide.css'

export function Reader({ article, children }: {
  article: Article
  children?: React.ReactNode
}) {
  const back = <Link className="backlink" href="/guide">
    <ArrowLeft size={17} />К инструкциям
  </Link>
  return <main className="page reader">
    {back}
    <h1>{article.title}</h1>
    <p>{article.description}</p>
    <div className="reading-grid">
      <nav aria-label="Содержание">
        <strong>В этой статье</strong>
        {article.sections.map(({ title }, i) => <a key={i} href={'#part-' + (i + 1)}>{title}</a>)}
      </nav>
      <article className="card panel">
        {article.sections.map((part, i) =>
          <section id={'part-' + (i + 1)} key={i}>
            <h2>{part.title}</h2>
            <GuideBody section={part} />
          </section>)}
        {children}
        <footer>
          {back}
          {article.action && <Link className="textlink" href={article.action[0]}>{article.action[1]}</Link>}
        </footer>
      </article>
    </div>
  </main>
}
