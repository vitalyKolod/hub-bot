'use client'
import Link from 'next/link'
import { useState, useRef, useEffect } from 'react'
import { RequestForm, RequestList, type RequestItem } from './library-requests'
import { TrendingUp, Clock, Inbox, Archive, LayoutGrid, Bookmark, Download, ExternalLink, Eye, EyeOff, Film, Send, ImageOff } from 'lucide-react'
import { Heading } from './dashboard'
import { count, post, useData, useHub } from '@/lib/data'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { packProductIcon, packCategoryIcon } from './pack-icons'
import { Choice, SearchBox } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { fetchFile } from './flow'
import { ProductLogo } from './subscription-card'
import { api } from '@/lib/api'
import { keepPreviousData, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useToast } from './toast'
import { BufferTools, GroupSettings, PackForm } from './pack-form'
import './library.css'

export type PackLink = { label: string; url: string }
export type Pack = {
  draft: boolean; topic: string; mediaKey: string
  id: string; product: string; title: string; categories: string[]; links: PackLink[]
  published: boolean; favorite: boolean; saves: number; mime: string; telegram: boolean; version: string
}
export type Library = { total?: number; favoriteCount?: number; more?: boolean; topics: Record<string,string[]>; groups: { product: string; name: string; chat: string; topics: {name: string; thread: string}[] }[]; packs: Pack[]; products: { id: string; name: string }[]; categories: string[] }

export function Media({ path, mime, large, ready, onLoad, first }: { ready?: string; onLoad?: (url: string) => void; first?: boolean; path: string; mime: string; large?: boolean }) {
  const box = useRef<HTMLDivElement>(null)
  const [local, set] = useState('')
  const src = ready || local
  const [error, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!mime || ready) return
    const controller = new AbortController()
    let url = ''
    function load() {
      fetchFile(path, undefined, controller.signal).then(blob => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(blob)
        set(url)
        onLoad?.(url)
      }).catch(() => { if (!controller.signal.aborted) fail(true) })
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      load()
    }, { rootMargin: '150px' })
    if (first || large) load()
    else if (box.current) observer.observe(box.current)
    return () => {
      observer.disconnect()
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [path, attempt, first, large, mime, ready, onLoad])
  if (!mime) return <div className="pack-media"><span>Нет обложки</span></div>
  return <div ref={box} className="pack-media">
    {error ? large ? <button className="secondary-button" onClick={() => { fail(false); set(''); retry(attempt + 1) }}>Повторить загрузку</button>
      : <span><ImageOff size={17} /> Нет превью</span>
      : !src ? <div className="skeleton" /> : mime.startsWith('video/')
        ? <video src={src} muted playsInline controls={large} loop preload="metadata"
          onError={() => fail(true)} onMouseEnter={e => {
            if (!large && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
              void e.currentTarget.play().catch(() => {})
          }} onMouseLeave={e => { if (!large) e.currentTarget.pause() }} />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={src} fetchPriority={first ? 'high' : 'auto'} decoding="async" alt="" onError={() => fail(true)} />}
  </div>
}

function PackLinks({ links }: { links: PackLink[] }) {
  return <div className="pack-links">{links.map(({ label, url }) => {
    const download = /скачать|download/i.test(label)
    return <a key={url} className={download ? 'accent-button' : 'secondary-button'} target="_blank" rel="noopener noreferrer" href={url}>
      {download ? <Download size={15} /> : <ExternalLink size={15} />}{label}
    </a>
  })}</div>
}

function PackCard({ pack, product, admin, path, data, done, first }: { first: boolean; data: Library; done: (draft: boolean) => void; pack: Pack; product: string; admin: boolean; path: string }) {
  const [previewUrl, setPreviewUrl] = useState('')
  const client = useQueryClient()
  const toast = useToast()
  const change = useMutation({
    mutationFn: (value: boolean) => post<{ saves?: number }>(path + '/' + pack.id + (admin ? '/publish' : '/favorite'), { value }),
    onSuccess: async (result, value) => {
      if (!admin) return client.invalidateQueries({ queryKey: [path] })
      client.setQueryData<Library>([path], old => old && ({ ...old, packs: old.packs.map(p =>
        p.id === pack.id ? { ...p, [admin ? 'published' : 'favorite']: value, saves: result.saves ?? p.saves } : p) }))
      if (admin) await Promise.all([path,'/api/library'].map(key => client.invalidateQueries({queryKey:[key]})))
    },
    onError: error => toast(error.message),
  })
  const preview = path + '/' + pack.id + '/preview'
  const active = admin ? pack.published : pack.favorite
  const label = admin ? active ? 'Скрыть' : 'Опубликовать' : active ? 'Убрать из избранного' : 'В избранное'
  const Mark = admin ? active ? Eye : EyeOff : Bookmark
  return <article className="pack-card card">
    {admin && <PackForm data={data} pack={pack} done={done}/>}
    <Dialog>
      <DialogTrigger disabled={pack.draft} className="pack-open" aria-label={'Открыть ' + pack.title}>
        <Media path={preview} mime={pack.mime} first={first} onLoad={setPreviewUrl} />
        {pack.mime.startsWith('video/') && <span className="pack-type"><Film size={14} />Видео</span>}
        <span className="pack-body">
          <span className="pack-source">{pack.product && <ProductLogo id={pack.product} />}{product || 'Без группы'}{pack.topic && ' · ' + pack.topic}
            {admin && pack.telegram && <Send size={14} aria-label="Из Telegram" />}</span>
          <span className="pack-name">
            <strong>{pack.title || 'Черновик'}</strong>
            {!pack.draft && <span className="pack-saves" title={count(pack.saves, ['сохранение','сохранения','сохранений'])}>
              <Bookmark size={14} aria-hidden/>{pack.saves}
            </span>}
          </span>
          <span className="pack-types">{pack.categories.slice(0, 2).join(' · ')}
            {pack.categories.length > 2 && '  +' + (pack.categories.length - 2)}</span>
        </span>
      </DialogTrigger>
      <DialogContent className="pack-dialog" aria-describedby={undefined}>
        <DialogTitle>{pack.title}</DialogTitle>
        <Media path={preview} mime={pack.mime} ready={previewUrl} large />
        <div className="pack-source">{pack.product && <ProductLogo id={pack.product} />}{product || 'Без группы'}{pack.topic && ' · ' + pack.topic}</div>
        <p>{pack.categories.join(' · ')}</p>
        <PackLinks links={pack.links} />
      </DialogContent>
    </Dialog>
    {!pack.draft && <button className="pack-mark" aria-pressed={active} aria-label={label + ' «' + pack.title + '»'} title={label}
      disabled={change.isPending} onClick={() => change.mutate(!active)}>
      <Mark size={18} fill={!admin && active ? 'currentColor' : 'none'} />
      {admin && !active && 'Скрыт'}
    </button>}
    {!pack.draft && <PackLinks links={pack.links.slice(0, 2)} />}
  </article>
}

export function ContentLibrary({ admin = false }: { admin?: boolean }) {
  const { me } = useHub()
  const path = admin ? '/api/admin/library' : '/api/library'
  const studio = useData<Library>(path, 15000, admin)
  const [revision, reset] = useState(0)
  const [query, search] = useState('')
  const [product, choose] = useState('all')
  const [category, filter] = useState('all')
  const [view, switchView] = useState('all')
  const requests = useData<RequestItem[]>(path + '/requests', 15000, view === 'requests' || admin)
  const [popular, sortBySaves] = useState(false)
  const only = view === 'saved'
  const params = new URLSearchParams({ product, category, q: query.trim(), saved: String(only), sort: popular ? 'popular' : 'new' })
  const feed = useInfiniteQuery({
    enabled: !admin,
    queryKey: [path, params.toString()],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api<Library>(path + '?' + params + '&page=' + pageParam, { signal }),
    getNextPageParam: (last, pages) => last.more ? pages.length : undefined,
    placeholderData: keepPreviousData,
    staleTime: 10000,
    refetchInterval: 60000,
  })
  const { isLoading, error, refetch } = admin ? studio : feed
  const data = admin ? studio.data : feed.data?.pages[0]
  const end = useRef<HTMLButtonElement>(null)
  const { hasNextPage, fetchNextPage, isFetching, isFetchNextPageError } = feed
  useEffect(() => {
    if (admin || view === 'requests' || !end.current || !hasNextPage || isFetching || isFetchNextPageError) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) void fetchNextPage({ cancelRefetch: false })
    }, { rootMargin: '350px' })
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [admin, view, hasNextPage, isFetching, isFetchNextPageError, fetchNextPage])
  function show(view: string) {
    switchView(view); reset(n => n + 1); search(''); choose('all'); filter('all')
  }
  function done(draft: boolean) { show(draft ? 'draft' : 'all') }
  if (isLoading) return <PageSkeleton />
  if (!data) return <main className="page"><ErrorState retry={refetch} message={error?.message} /></main>
  const products = Object.fromEntries(data.products.map(p => [p.id, p.name]))
  const items = !admin ? [...new Map(feed.data?.pages.flatMap(page => page.packs.map(pack => [pack.id, pack] as const))).values()]
    : data.packs.filter(p => (view === 'draft' ? p.draft : !p.draft && (only ? !p.published : p.published)) &&
    (product === 'all' || p.product === product) && (category === 'all' || p.categories.includes(category)) &&
    [p.title, p.topic, p.product, products[p.product], ...p.categories].join(' ').toLowerCase().includes(query.trim().toLowerCase()))
  if (admin && popular && view !== 'draft') items.sort((a,b) => b.saves - a.saves)
  return <main className="page library" data-admin={admin}>
    <Heading title="Библиотека контента" tools={false} />
    {admin && <div className="library-admin">
      <Link href="/library" className="textlink">Моя библиотека</Link>
      <GroupSettings data={data}/>
      <PackForm data={data} done={done}/>
    </div>}
    <div className="library-navigation">
    <div className="library-tabs">
      <button aria-pressed={view === 'all'} onClick={() => show('all')}><LayoutGrid size={16}/>{admin ? 'Опубликовано' : 'Все паки'} <span>{data.total ?? data.packs.filter(p => p.published).length}</span></button>
      {admin && <button aria-pressed={view === 'draft'} onClick={() => show('draft')}><Archive size={16}/>Буфер <span>{data.packs.filter(p => p.draft).length}</span></button>}
      <button aria-pressed={only} onClick={() => show('saved')}>
        {admin ? <EyeOff size={16}/> : <Bookmark size={16}/>}{admin ? 'Скрытые' : 'Избранное'}
        <span>{data.favoriteCount ?? data.packs.filter(p => !p.draft && !p.published).length}</span>
      </button>
      <button aria-pressed={view === 'requests'} onClick={() => show('requests')}><Inbox size={16}/>{admin ? 'Запросы' : 'Мои запросы'}
        {admin && requests.data?.some(r => r.status === 'new') && <span>{requests.data.filter(r => r.status === 'new').length}</span>}
      </button>
    </div>
    {!admin && !!data.products.length && <RequestForm data={data} product={product} topic={category === 'Photoshop' ? 'Шаблоны PSD' : undefined} onCreated={() => show('requests')}/>}
    </div>
    {admin && view === 'draft' && <BufferTools data={data}/>}
    {view === 'requests' ? requests.isLoading ? <PageSkeleton/> : !requests.data ?
      <ErrorState retry={requests.refetch} message={requests.error?.message}/> :
      <RequestList data={data} admin={admin} rows={requests.data}/>
    : !data.products.length ? <EmptyState title="Нет активных подписок на контент"
      description="Подключи нужную коллекцию или вступи в команду с подпиской."
      action={<Link className="accent-button" href="/catalog">В каталог</Link>} /> : <>
      <div className="pack-filters catalog-filters">
        <SearchBox key={revision} label="Найти пак" value={query} change={search} />
        <Choice icon={packProductIcon} label="Подписка" options={{ all: 'Все подписки', ...products }} value={product} change={choose} />
        <Choice icon={packCategoryIcon} label="Категория" options={{ all: 'Все категории', ...Object.fromEntries(data.categories.map(c => [c,c])) }}
          value={category} change={filter} />
        {view !== 'draft' && <div className="pack-ranking" role="group" aria-label="Сортировка паков">
          <button aria-pressed={!popular} onClick={() => sortBySaves(false)}><Clock size={15}/>Новые</button>
          <button aria-pressed={popular} title="По количеству сохранений" onClick={() => sortBySaves(true)}>
            <TrendingUp size={16}/>Популярные
          </button>
        </div>}
      </div>
      {!items.length ? <EmptyState title={!(data.total ?? data.packs.length) ? 'Паков пока нет' :
        view === 'draft' && !data.packs.some(p => p.draft) ? 'Буфер пуст' :
        only && !query && product === 'all' && category === 'all' ? admin ? 'Нет скрытых паков' : 'В избранном пока пусто' : 'Ничего не найдено'}
        description={!(data.total ?? data.packs.length) ? 'Здесь появятся материалы из подключённых коллекций.' :
          view === 'draft' ? 'Сохрани пак в буфер, чтобы вернуться к нему позже.' : only && !admin ? 'Нажми на закладку в карточке пака, чтобы сохранить его здесь.' : 'Попробуй изменить фильтры.'} />
        : <div className="pack-grid" aria-busy={!admin && feed.isPlaceholderData}>{items.map((pack, index) =>
          <PackCard first={index === 0} key={pack.id + pack.mediaKey} pack={pack} product={products[pack.product]} data={data} done={done} admin={admin} path={path} />)}</div>}
      {!admin && hasNextPage && <button className="secondary-button pack-more" ref={end} disabled={isFetching}
        onClick={() => void fetchNextPage({ cancelRefetch: false })}>
        {isFetchNextPageError ? 'Повторить загрузку' : isFetching ? 'Загрузка…' : 'Показать ещё'}
      </button>}
    </>}
    {!admin && me.permissions.includes('library.manage') && <Link className="textlink mt-5 inline-flex" href="/admin/library">Управление контентом</Link>}
  </main>
}
