'use client'
import { useEffect, useRef, useState } from 'react'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import Image from 'next/image'
import { ChevronUp, Newspaper, Trash2 } from 'lucide-react'
import { date, useAction, useData } from '@/lib/data'
import { api } from '@/lib/api'
import type { MessageNode, Publication } from '@/lib/announcement'
import { EmptyState } from './ui'
import { SkeletonRows } from './page-skeleton'
import { SectionArt } from './empty-art'
import { Heading } from './dashboard'
import { Confirm } from './controls'
import { PublicationBody } from './publication'
import dynamic from 'next/dynamic'

const Publish = dynamic(() => import('./publish').then(module => module.Publish))
const StoryEditor = dynamic(() => import('./story-editor').then(module => module.StoryEditor))

type Story = { _id: string; createdAt: string; updatedAt: string; rich: boolean; title: string; text: string }
type Feed = { items: Story[]; more: boolean }

function firstPhoto(nodes: MessageNode[]): string | undefined {
  for (const node of nodes) {
    if (typeof node === 'string') continue
    const src = node.tag === 'photo' ? node.src : firstPhoto(node.children)
    if (src) return src
  }
}

function StoryCard({ item, admin, latest }: { item: Story; admin?: boolean; latest?: boolean }) {
  const [open, toggle] = useState(() => !latest && typeof window !== 'undefined' && location.hash === '#' + item._id)
  const card = useRef<HTMLElement | null>(null)
  const observeCard = (node: HTMLElement | null) => { card.current = node }
  const [near, setNear] = useState(false)
  useEffect(() => {
    if (!card.current || !item.rich || near) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setNear(true)
    }, { rootMargin: '200px' })
    observer.observe(card.current)
    return () => observer.disconnect()
  }, [near, item.rich])
  const remove = useAction()
  const path = '/api/announcements/' + item._id
  const story = useQuery({ queryKey: [path, item.updatedAt], enabled: item.rich && (open || near),
    queryFn: () => api<Publication>(path), staleTime: Infinity, refetchInterval: false, refetchOnWindowFocus: false })
  const content: Publication | undefined = item.rich ? story.data :
    { order: ['title','message','cover','buttons'], message: [item.text], buttons: [] }
  const cover = content?.cover?.src || firstPhoto(content?.message || [])
  const image = cover && <Image unoptimized width={480} height={270} alt="" src={cover}/>
  const time = <time dateTime={item.createdAt}>{date(item.createdAt)}</time>
  if (latest) return <Link prefetch={false} ref={observeCard} className="latest-story" href={'/news#'+item._id}>
    {image}{time}<strong>{item.title}</strong><p>{item.text}</p><span className="textlink">Читать подробнее</span>
  </Link>
  return <article ref={observeCard} className="story" id={item._id}>
    <button className="story-summary" aria-expanded={open} onClick={()=>toggle(!open)}>
      <span className="story-icon"><Newspaper size={18}/></span>
      <span><span className="story-meta">{content?.stories ? 'Сторис' : 'ХАБ'} {time}</span>
        {!open && <><strong>{item.title}</strong><span className="story-excerpt">{item.text}</span></>}
      </span>
      {open ? <ChevronUp size={18}/> : image}
    </button>
    {open && <div className="story-detail">
      {content ? <PublicationBody content={content} title={item.title} update/> :
        story.error ? <button onClick={()=>story.refetch()}>Повторить загрузку</button> : 'Загрузка…'}
      {admin && <div className="story-actions">
        {content?.stories ? <StoryEditor draft={{id:item._id,title:item.title,slides:content.stories}}/> : content && <Publish news draft={{id:item._id,title:item.title,content}}/>}
        <Confirm title="Удалить новость?" description="Новость исчезнет из ленты и уведомлений у всех пользователей."
          run={()=>remove.mutate({path:'/api/admin/news/'+item._id,body:{action:'delete'}})}>
          <button disabled={remove.isPending}><Trash2 size={16}/>Удалить</button>
        </Confirm>
      </div>}
    </div>}
  </article>
}

export function LatestNews() {
  const feed = useData<Feed>('/api/news?limit=1',60000)
  const item = feed.data?.items[0]
  return <section className="card panel latest-news">
    <div className="between"><h2>Последняя новость</h2><Link prefetch={false} className="textlink" href="/news">Все новости</Link></div>
    {item ? <StoryCard latest item={item}/> : feed.isLoading ? <SkeletonRows count={1} news /> :
      feed.error ? <p className="muted">{feed.error.message}</p> :
      <div className="dashboard-empty">
        <SectionArt kind="news"/>
        <h3>Новостей пока нет</h3>
        <p>Здесь появится следующая новость ХАБа.</p>
      </div>}
  </section>
}

export function NewsFeed({admin=false}:{admin?:boolean}) {
  const feed = useInfiniteQuery({
    queryKey: ['/api/news'],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Feed>('/api/news?offset=' + pageParam, { signal }),
    getNextPageParam: (last, _, offset) => last.more ? offset + last.items.length : undefined,
    staleTime: 10000, refetchInterval: 60000, refetchOnWindowFocus: true,
  })
  const items = Array.from(new Map(feed.data?.pages.flatMap(page => page.items.map(item => [item._id, item] as const))).values())
  return <main className="page">
    <Heading title="Новости" tools={false}/>
    {admin && <section className="news-create" aria-label="Добавить обновление">
      <h2>Добавить обновление</h2>
      <StoryEditor/><Publish news/>
    </section>}
    <section className="card news-feed" data-admin={admin}>
      {items?.map(item=><StoryCard key={item._id} item={item} admin={admin}/>)}
      {feed.isLoading ? <SkeletonRows news /> : !items.length && (feed.error
        ? <p className="muted">{feed.error.message}</p>
        : <EmptyState inline art="news" title="Новостей пока нет"/>)}
      {feed.hasNextPage && <button className="secondary-button" disabled={feed.isFetching}
        onClick={()=>feed.fetchNextPage()}>{feed.isFetchingNextPage ? 'Загрузка…' : feed.isFetchNextPageError ? 'Повторить' : 'Показать ещё'}</button>}
    </section>
  </main>
}
