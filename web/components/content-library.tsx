'use client'
import { RotateCcw } from 'lucide-react'
import { FilmArt } from './empty-art'
import { LibraryFilters } from './library-filters'
import { libraryThemes } from '@/lib/library-themes'
import { libraryFeed } from '@/lib/library-feed'
import { expandCard, reduced, useGridMotion } from './hub-motion'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { orderedLinks, packDetailLinks } from '@/lib/pack-links'
import { ComingSoon } from "./coming-soon"
import { memo, createContext, useCallback, useContext, useState, useRef, useEffect, useSyncExternalStore, type ReactNode } from 'react'
import { PackQualities } from './request-controls'
import { allowedFormats, packQualities, requestedOnly } from '@/lib/request-formats'
import { RequestForm, RequestList, useRequestSummary } from './library-requests'
import { ArrowUp, TrendingUp, History, Clock, Inbox, Archive, LayoutGrid, List, Monitor, Bookmark, Download, ExternalLink, Eye, EyeOff, Lock, Film, Send, ImageOff } from 'lucide-react'
import { Heading } from './dashboard'
import { count, post, useData, useHub } from '@/lib/data'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { packProductIcon, packCategoryIcon, packThemeIcon } from './pack-icons'
import { Choice, SearchBox } from './controls'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { authHeader } from '@/lib/telegram'
import { ProductLogo } from './subscription-card'
import { api } from '@/lib/api'
import { useQuery, useInfiniteQuery, useMutation, useMutationState, useQueryClient } from '@tanstack/react-query'
import { useToast } from './toast'
import { BufferTools, GroupSettings, PackForm } from './pack-form'
import './library.css'

export type PackLink = { label: string; url: string }
export type Pack = {
  formats?: string[]; unavailable?: string[]
  locked?: boolean; draft: boolean; poster?: boolean; topic: string; mediaKey: string
  id: string; product: string; title: string; themes?: string[]; categories: string[]; links: PackLink[]
  published: boolean; favorite: boolean; saves: number; mime: string; telegram: boolean; version: string
}
export type Library = { themes?: string[]; hidden?: boolean; visible?: boolean; requestDomains?: Record<string, string>; total?: number; favoriteCount?: number; more?: boolean; topics: Record<string,string[]>; groups: { product: string; name: string; chat: string; topics: {name: string; thread: string}[] }[]; packs: Pack[]; products: { id: string; name: string }[]; categories: string[] }

function StillFrame({ src, fail }: { src: string; fail: (value: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const frame = canvas.current
    if (!frame) return
    const image = new Image()
    image.onload = () => {
      // Canvas reads the first frame of an animated GIF or WebP.
      frame.width = Math.min(image.naturalWidth, 960)
      frame.height = Math.max(1, Math.round(frame.width * image.naturalHeight / image.naturalWidth))
      frame.getContext('2d')?.drawImage(image, 0, 0, frame.width, frame.height)
      image.onload = image.onerror = null
      image.removeAttribute('src')
    }
    image.onerror = () => fail(true)
    image.src = src
    return () => { image.onload = image.onerror = null }
  }, [src, fail])
  return <canvas ref={canvas} aria-hidden="true" />
}

const mobileFeed = '(max-width: 760px), (pointer: coarse), (hover: none)'

async function previewPart(path: string, part: number, signal: AbortSignal) {
  const url = new URL(path, window.location.origin)
  if (url.pathname.endsWith('/preview')) url.searchParams.set('part', String(part))
  const response = await fetch(url, { signal, cache: 'no-store', headers: { authorization: authHeader() } })
  if (!response.ok) throw new Error('Не удалось получить обложку')
  return { blob: await response.blob(), more: response.headers.get('x-hub-more') === '1' }
}

type LibraryCache = Map<string, Blob>
const PreviewCache = createContext<LibraryCache | null>(null)

function useIntro(path: string, enabled: boolean) {
  const cache = useContext(PreviewCache)
  const intro = path.replace('/preview?', '/intro?')
  return useQuery({
    queryKey: ['pack-intro', intro],
    enabled: enabled && intro !== path && !cache?.has(path),
    initialData: () => cache?.get(intro),
    queryFn: ({ signal }) => loadBlob(cache, intro, signal),
    staleTime: Infinity, gcTime: 0, retry: false, refetchInterval: false, refetchOnWindowFocus: false,
  })
}

function WarmIntro({ path, done }: { path: string; done: (path: string) => void }) {
  const { isPending, fetchStatus } = useIntro(path, true)
  useEffect(() => {
    if (!isPending || fetchStatus === 'idle') done(path)
  }, [path, done, isPending, fetchStatus])
  return null
}

// Keep the observers local to the feed. Losing the last observer aborts an unfinished request.
function WarmPreviews({ grid }: { grid: React.RefObject<HTMLDivElement | null> }) {
  const cache = useContext(PreviewCache)
  const [paths, setPaths] = useState<string[]>([])
  const done = useCallback((path: string) => setPaths(queue => queue.filter(item => item !== path)), [])
  useEffect(() => {
    const root = grid.current
    if (!root) return
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection
    const mobile = window.matchMedia(mobileFeed)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    let lastY = window.scrollY
    let direction = 1
    let timer: number
    const visible = new Set<HTMLElement>()
    function update() {
      const tiles = Array.from(visible, tile => {
        const rect = tile.getBoundingClientRect()
        return { path: tile.dataset.motionPath!, y: rect.top + rect.height / 2 - innerHeight / 2, x: rect.left }
      })
      tiles.sort((a, b) => Math.abs(a.y) - Math.abs(b.y) || a.x - b.x)
      const current = tiles[0]
      if (mobile.matches && current) {
        const next = tiles.find(tile => (tile.y - current.y) * direction > 0) ?? tiles[1]
        setPaths(next ? [current.path, next.path] : [current.path])
      } else {
        // Limit candidates before checking the cache so a stationary grid cannot cycle through every clip.
        const paths = tiles.filter(tile => Math.abs(tile.y) <= innerHeight / 2 + 60).slice(0, 12).map(tile => tile.path)
        setPaths(paths.filter(path => !cache?.has(path) && !cache?.has(path.replace('/preview?', '/intro?'))))
      }
    }
    function schedule() {
      clearTimeout(timer)
      if (document.hidden || reduced.matches || connection?.saveData || /2g|3g/.test(connection?.effectiveType ?? '')) {
        setPaths([])
        return
      }
      if (lastY !== window.scrollY) direction = Math.sign(window.scrollY - lastY)
      lastY = window.scrollY
      timer = window.setTimeout(update, 100)
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const tile = entry.target as HTMLElement
        if (entry.isIntersecting) visible.add(tile)
        else visible.delete(tile)
      }
      schedule()
    }, { rootMargin: '140px 0px' })
    function sync() {
      observer.disconnect()
      visible.clear()
      root?.querySelectorAll('[data-motion-path]').forEach(tile => observer.observe(tile))
      schedule()
    }
    const changes = new MutationObserver(sync)
    changes.observe(root, { childList: true })
    sync()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    document.addEventListener('visibilitychange', schedule)
    reduced.addEventListener('change', schedule)
    return () => {
      changes.disconnect()
      observer.disconnect()
      clearTimeout(timer)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
      document.removeEventListener('visibilitychange', schedule)
      reduced.removeEventListener('change', schedule)
    }
  }, [grid, cache])
  return paths.slice(0, 2).map(path => <WarmIntro key={path} path={path} done={done}/>)
}

async function fetchPreview(path: string, signal: AbortSignal) {
  const parts: Blob[] = []
  for (let part = 0; part < 17; part++) {
    signal.throwIfAborted()
    const { blob, more } = await previewPart(path, part, signal)
    parts.push(blob)
    if (!more) return parts.length === 1 ? parts[0] : new Blob(parts, { type: parts[0].type })
  }
  throw new Error('Превью слишком большое')
}

async function loadBlob(cache: LibraryCache | null, path: string, signal: AbortSignal) {
  const blob = cache?.get(path) ?? await fetchPreview(path, signal)
  const limit = 24 * 1024 * 1024
  if (cache && !signal.aborted && blob.size <= limit) {
    cache.delete(path)
    let total = blob.size
    for (const item of cache.values()) total += item.size
    for (const [key, item] of cache) {
      if (total <= limit && cache.size < 48) break
      total -= item.size
      cache.delete(key)
    }
    cache.set(path, blob)
  }
  return blob
}

function watchVisibility(update: () => void) {
  document.addEventListener('visibilitychange', update)
  return () => document.removeEventListener('visibilitychange', update)
}

function MotionLayer({ path, mime }: { path: string; mime: string }) {
  const visible = useSyncExternalStore(watchVisibility, () => !document.hidden, () => false)
  return visible ? <MotionPlayer path={path} mime={mime} /> : null
}

// Stop pending media reads before revoking the blob, including during rapid hover changes.
function releaseMotion(element: HTMLVideoElement | HTMLImageElement, url: string) {
  element.removeAttribute('src')
  if (element instanceof HTMLVideoElement) element.load()
  URL.revokeObjectURL(url)
}

function MotionPlayer({ path, mime }: { path: string; mime: string }) {
  const cache = useContext(PreviewCache)
  const start = useRef<HTMLVideoElement>(null)
  const player = useRef<HTMLVideoElement>(null)
  const image = useRef<HTMLImageElement>(null)
  const [shown, show] = useState(false)
  const motion = useQuery({
    queryKey: ['pack-motion', path],
    initialData: () => cache?.get(path),
    staleTime: Infinity,
    queryFn: ({ signal }) => loadBlob(cache, path, signal),
    refetchInterval: false, refetchOnWindowFocus: false, gcTime: 0, retry: 1,
  })
  // Play animated images directly so their first frames and loop count stay intact.
  const intro = useIntro(path, mime.startsWith('video/') && !motion.data).data
  const clip = !shown && intro?.size ? intro : undefined
  useEffect(() => {
    const video = start.current
    if (!clip || !video) return
    const url = URL.createObjectURL(clip)
    video.src = url
    video.muted = true
    void video.play().catch(() => {})
    return () => releaseMotion(video, url)
  }, [clip])
  useEffect(() => {
    const element = player.current ?? image.current
    if (!motion.data || !element) return
    const url = URL.createObjectURL(motion.data)
    element.src = url
    return () => releaseMotion(element, url)
  }, [motion.data])
  return <>
    {clip && <video ref={start} className="pack-motion" muted playsInline
      style={{opacity: 0}} onPlaying={e => { e.currentTarget.style.opacity = '1' }}/>}
    {motion.data ? mime.startsWith('video/')
      ? <video className="pack-motion" style={{opacity: shown ? 1 : 0}} ref={player} muted playsInline loop
          onLoadedMetadata={event => {
            const video = event.currentTarget
            const time = start.current?.currentTime ?? 0
            if (time && time < video.duration) video.currentTime = time
            video.muted = true
            void video.play().catch(() => {})
          }}
          onPlaying={() => show(true)} onError={() => show(false)}/>
      // eslint-disable-next-line @next/next/no-img-element
      : <img className="pack-motion" hidden={!shown} ref={image} onLoad={() => show(true)} onError={() => show(false)} alt=""/>
      : <span className="sr-only" role="status">{motion.isError ? 'Анимация временно недоступна' : 'Загрузка анимации'}</span>}
  </>
}

export function Media({ path: fullPath, mime: originalMime, ready: shared, onLoad: notify, first, playing, onInvalid, poster, autoPlay = false }: {
  autoPlay?: boolean
  poster?: boolean
  playing?: boolean; ready?: string; onLoad?: (url: string | undefined) => void; first?: boolean
  path: string; mime: string; onInvalid?: (warning: string) => void
}) {
  const cache = useContext(PreviewCache)
  const [fallback, setFallback] = useState(false)
  const still = poster && !fallback
  const path = still ? fullPath.replace('/preview?', '/poster?') : fullPath
  const mime = still ? 'image/jpeg' : originalMime
  const ready = poster ? undefined : shared
  const onLoad = poster ? undefined : notify
  const [previewActive, setPreviewActive] = useState(() =>
    autoPlay && typeof window !== 'undefined' && window.matchMedia(mobileFeed).matches && !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const play = playing ?? previewActive
  const tile = playing !== undefined
  const box = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [local, set] = useState('')
  const src = ready || local
  const [error, fail] = useState(false)
  useEffect(() => {
    if (error) onInvalid?.(mime.startsWith('video/') ? 'Видео не открывается' : 'Изображение не открывается')
  }, [error, mime, onInvalid])
  useEffect(() => {
    // An empty shared URL means the card is already loading this preview.
    if (!mime || ready !== undefined) return
    const element = box.current
    if (!element) return
    const mobile = tile && window.matchMedia(mobileFeed).matches
    const retainNearbyOnly = tile || still
    let controller: AbortController | undefined
    let timer: number
    let url = ''
    function load() {
      if (controller) return
      controller = new AbortController()
      const { signal } = controller
      loadBlob(cache, path, signal).then(blob => {
        if (signal.aborted) return
        url = URL.createObjectURL(blob)
        set(url)
        onLoad?.(url)
      }).catch(() => {
        if (signal.aborted) return
        if (still) setFallback(true)
        else {
          fail(true)
          onLoad?.(undefined)
        }
      })
    }
    function release() {
      window.clearTimeout(timer)
      controller?.abort()
      controller = undefined
      if (url) URL.revokeObjectURL(url)
      url = ''
    }
    // Prefetch near the screen, but keep a wider buffer for short reverse scrolls.
    const nearby = new IntersectionObserver(([entry]) => {
      window.clearTimeout(timer)
      if (!entry.isIntersecting) return
      if (mobile) timer = window.setTimeout(load, 90)
      else { if (!retainNearbyOnly) nearby.disconnect(); load() }
    }, { rootMargin: '150px' })
    const retention = retainNearbyOnly ? new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting || !controller) return
      release()
      set('')
      fail(false)
      onLoad?.('')
    }, { rootMargin: '750px' }) : null
    if (first && !mobile) load()
    if (!first || retainNearbyOnly) nearby.observe(element)
    retention?.observe(element)
    return () => {
      nearby.disconnect()
      retention?.disconnect()
      release()
    }
  }, [cache, path, first, mime, ready, onLoad, tile, still])
  useEffect(() => {
    const player = video.current
    if (!player || !src || error) return
    if (!play) {
      player.pause()
      if (player.currentTime) player.currentTime = 0
      return
    }
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let visible = true
    const sync = () => {
      if (visible && !motion.matches && !document.hidden) void player.play().catch(() => {})
      else player.pause()
    }
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync() })
    sync()
    observer.observe(player)
    motion.addEventListener('change', sync)
    document.addEventListener('visibilitychange', sync)
    return () => {
      observer.disconnect()
      motion.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', sync)
      player.pause()
    }
  }, [src, error, play])
  if (!mime) return <div className="pack-media"><span>Нет обложки</span></div>
  return <div ref={box} className="pack-media"
    onPointerMove={event => {
      // Opening the dialog beneath a stationary pointer is not a hover gesture.
      if (playing == null && !previewActive && event.pointerType !== 'touch' &&
          window.matchMedia('(prefers-reduced-motion: no-preference)').matches) setPreviewActive(true)
    }}
    onPointerLeave={event => { if (playing == null && event.pointerType !== 'touch') setPreviewActive(false) }}
    onPointerUp={event => { if (playing == null && event.pointerType === 'touch') setPreviewActive(value => !value) }}>
    {still && play && /^(video\/|image\/(gif|webp))/.test(originalMime) && <MotionLayer key={fullPath} path={fullPath} mime={originalMime}/>}
    {error ? <span><ImageOff size={17} /> Нет превью</span>
      : !src ? <div className="skeleton" /> : mime.startsWith('video/')
        ? <video ref={video} src={src} muted playsInline loop preload="auto"
          onError={() => fail(true)} />
        : !play && /^image\/(gif|webp)$/i.test(mime) ? <StillFrame src={src} fail={fail} />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={src} fetchPriority={first ? 'high' : 'auto'} decoding="async" alt="" onError={() => fail(true)} />}
  </div>
}

function PackAction({ url, children, ...props }: {
  url: string; children: ReactNode; className: string; title?: string; 'aria-label'?: string
}) {
  const client = useQueryClient()
  const toast = useToast()
  const [pending, setPending] = useState(false)
  if (!url.startsWith('/api/library/')) return <a {...props} href={url} target="_blank" rel="noopener noreferrer">{children}</a>
  async function open() {
    setPending(true)
    const tab = window.open('about:blank', '_blank')
    if (tab) tab.opener = null
    try {
      const result = await api<{ url: string }>(url)
      if (tab) tab.location.replace(result.url)
      else window.location.assign(result.url)
    } catch (error) {
      tab?.close()
      toast(error instanceof Error ? error.message : 'Не удалось скачать пак')
      void client.invalidateQueries({ queryKey: ['/api/library'] })
    } finally {
      setPending(false)
    }
  }
  return <button {...props} type="button" disabled={pending} onClick={open}>{children}</button>
}

function PackLinks({ links, purchase }: { links: PackLink[]; purchase?: string }) {
  const { source, files } = packDetailLinks(links)
  const caption = <><Download size={15} />Скачать</>
  return <div className="pack-links">
    {source && <a className="pack-origin muted hover:underline" target="_blank" rel="noopener noreferrer" href={source.url}>Источник</a>}
    {purchase ? <Link className="accent-button pack-buy" href={purchase}><Lock size={15}/>Купить подписку</Link>
      : files.length === 1 ? <PackAction className="accent-button" url={files[0].url}>{caption}</PackAction>
      : files.length > 1 && <Popover>
        <PopoverTrigger className="accent-button">{caption}</PopoverTrigger>
        <PopoverContent align="end" collisionPadding={12} aria-label="Выбери файл" className="pack-file-menu">
          {files.map(({ label, url }) => <PackAction key={url} className="secondary-button" url={url}>{label}</PackAction>)}
        </PopoverContent>
      </Popover>}
  </div>
}

function subscriptionPath(pack: Pack) {
  return pack.product ? '/catalog/' + encodeURIComponent(pack.product) : '/catalog'
}

function PackQuickDownload({ pack }: { pack: Pack }) {
  if (pack.locked) return <Link className="pack-quick" href={subscriptionPath(pack)} aria-label="Купить подписку" title="Купить подписку">
    <Lock size={17} />
  </Link>
  const download = orderedLinks(pack.links).find(link => /скачать|download/i.test(link.label))
  return download ? <PackAction className="pack-quick" url={download.url}
    aria-label={'Скачать «' + pack.title + '»'} title="Скачать"><Download size={19} /></PackAction> : null
}

export function PackDetails({ pack, product, preview, previewUrl, admin, bookmark, back, data }: {
  data?: Library
  back?: ReactNode
  bookmark?: ReactNode
  pack: Pack; product: string; preview: string; previewUrl?: string; admin: boolean
}) {
  const source = !admin && !back && orderedLinks(pack.links).find(link => link.label === 'Источник')?.url
  return <DialogContent onOpenAutoFocus={expandCard} className="pack-dialog pack-info" data-match={!!back} data-admin={admin} aria-describedby={undefined}>
    <div className="pack-detail-cover">
      <Media poster={pack.poster} path={preview} mime={pack.mime} ready={previewUrl} first autoPlay />
      {bookmark}
    </div>
    <div className="pack-description">
      <DialogTitle>{pack.title}</DialogTitle>
      <div className="pack-source">{pack.product && <ProductLogo id={pack.product} />}{product || 'Без группы'}
        {admin && pack.topic && ' · ' + pack.topic}</div>
      {!!pack.categories.length && <ul className="pack-chips" aria-label={count(pack.categories.length, ['категория', 'категории', 'категорий'])}>
        {pack.categories.map(tag => <li key={tag}>{packCategoryIcon(tag)}{tag}</li>)}
      </ul>}
      <section className="pack-detail-themes" aria-label="Тематика">
        <h3>Тематика</h3>
        {pack.themes?.length ? <ul className="pack-chips">
          {pack.themes.map(theme => <li key={theme}>{packThemeIcon(theme)}{theme}</li>)}
        </ul> : <span>Не указана</span>}
      </section>
      {!admin && pack.locked && <p className="pack-access">Для скачивания нужна подписка{product ? ' на ' + product : ''}.</p>}
      {!admin && !pack.locked && <div className="pack-desktop-note"><Monitor size={17} aria-hidden="true" />
        <span>Скачать пак можно только на компьютере</span>
      </div>}
      <PackQualities product={pack.product} formats={pack.formats} unavailable={pack.unavailable}/>
      <PackLinks links={pack.links} purchase={pack.locked ? subscriptionPath(pack) : undefined} />
      {data && source && requestedOnly(allowedFormats(pack.product), pack).length > 0 &&
        <RequestForm data={data} product={pack.product} source={source}/>}
      {back}
    </div>
  </DialogContent>
}

// One observer and one delayed selection for the feed, regardless of its length.
function useVisiblePreview(enabled: boolean, pages: Library | Library[] | undefined, filter: string) {
  const grid = useRef<HTMLDivElement>(null)
  const [playing, select] = useState('')
  useEffect(() => {
    const root = grid.current
    if (!enabled || !root) return
    const mobile = window.matchMedia(mobileFeed)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
    const visible = new Set<Element>()
    const header = document.querySelector('.mobile-header')
    const navigation = root.closest('.library')?.querySelector('.library-navigation')
    const dock = document.querySelector('.dock')
    let timer: number
    let lastY = window.scrollY
    let down = false
    function choose() {
      const top = Math.max(0, header?.getBoundingClientRect().bottom ?? 0, navigation?.getBoundingClientRect().bottom ?? 0)
      const bottom = dock?.getBoundingClientRect().top || window.innerHeight
      if (window.scrollY !== lastY) down = window.scrollY > lastY
      lastY = window.scrollY
      let best = 0
      let row = 0
      let left = Infinity
      let id = ''
      for (const media of visible) {
        const rect = media.getBoundingClientRect()
        const height = Math.min(rect.bottom, bottom) - Math.max(rect.top, top)
        if (!rect.height || height <= 0 || height < Math.min(rect.height, bottom - top) * .35) continue
        // Prefer complete previews. When several fit, follow the direction of travel.
        const score = Math.round(100 * height / rect.height)
        const preferred = rect.top === row ? rect.left < left : down ? rect.top > row : rect.top < row
        if (score > best || (score === best && preferred)) {
          best = score
          row = rect.top
          left = rect.left
          id = media.parentElement?.dataset.packId ?? ''
        }
      }
      select(id)
    }
    function schedule() {
      window.clearTimeout(timer)
      if (!mobile.matches || reduced.matches || connection?.saveData || document.hidden) {
        select('')
        return
      }
      timer = window.setTimeout(choose, 180)
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target)
        else {
          visible.delete(entry.target)
          const id = entry.target.parentElement?.dataset.packId
          select(current => current === id ? '' : current)
        }
      }
      schedule()
    })
    function sync() {
      observer.disconnect()
      visible.clear()
      document.removeEventListener('scroll', schedule, true)
      if (mobile.matches && !reduced.matches && !connection?.saveData) {
        document.addEventListener('scroll', schedule, { capture: true, passive: true })
        root?.querySelectorAll('.pack-tile[data-playable] > .pack-media').forEach(media => observer.observe(media))
      }
      schedule()
    }
    sync()
    mobile.addEventListener('change', sync)
    reduced.addEventListener('change', sync)
    document.addEventListener('visibilitychange', schedule)
    window.addEventListener('resize', schedule)
    return () => {
      observer.disconnect()
      window.clearTimeout(timer)
      mobile.removeEventListener('change', sync)
      reduced.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', schedule)
      document.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
    }
  }, [enabled, pages, filter])
  return { grid, playing: enabled ? playing : '' }
}

const PackCard = memo(function PackCard({ pack, product, admin, path, data, done, first, autoplay, onDetails, directClose }: {
  directClose?: () => void
  autoplay: boolean; onDetails: (id: string) => void; first: boolean; data: Library; done: (draft: boolean) => void; pack: Pack; product: string; admin: boolean; path: string }) {
  const [hovered, setHovered] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | undefined>('')
  const client = useQueryClient()
  const toast = useToast()
  const { me, team } = useHub()
  const teamId = team?.id ?? ''
  const mutationKey = [path, admin ? 'publish' : 'favorite', me.telegramId, teamId, pack.id]
  const change = useMutation({
    mutationKey,
    scope: { id: mutationKey.join(':') },
    mutationFn: (value: boolean) => post<{ saves?: number }>(path + '/' + pack.id + (admin ? '/publish' : '/favorite?teamId=' + teamId), { value }),
    onSuccess: async (result, value) => {
      if (!admin) return
      client.setQueryData<Library>([path], old => old && ({ ...old, packs: old.packs.map(p =>
        p.id === pack.id ? { ...p, published: value, saves: result.saves ?? p.saves } : p) }))
      await Promise.all([path,'/api/library','/api/library/requests','/api/admin/library/requests','/api/admin/inbox'].map(key => client.invalidateQueries({queryKey:[key]})))
    },
    onSettled: (_, error) => {
      if (admin || client.isMutating({ mutationKey }) !== 1) return
      const refresh = client.invalidateQueries({ queryKey: [path] })
      if (!error) return refresh
    },
    onError: error => toast(error.message),
  })
  const preview = path + '/' + pack.id + '/preview?v=' + encodeURIComponent(pack.mediaKey)
  const qualities = packQualities(pack.formats)
  const playable = /^(video\/|image\/(gif|webp))/.test(pack.mime)
  const hint = pack.poster && pack.mime.startsWith('video/') ? preview : undefined
  const active = admin ? pack.published : pack.favorite
  const label = admin ? active ? 'Скрыть' : 'Опубликовать' : active ? 'Убрать из избранного' : 'В избранное'
  const Mark = admin ? active ? Eye : EyeOff : Bookmark
  const saves = count(pack.saves, ['сохранение', 'сохранения', 'сохранений'])
  const bookmark = !admin && <button className="pack-bookmark" aria-pressed={active} aria-label={label + ' «' + pack.title + '», ' + saves}
      title={saves} onClick={() => change.mutate(!active)}>
      <span>{pack.saves.toLocaleString('ru-RU')}</span>
      <Bookmark size={17} fill={active ? 'currentColor' : 'none'} />
    </button>
  if (directClose) return <Dialog open onOpenChange={open => { if (!open) directClose() }}>
    <PackDetails data={data} bookmark={bookmark} pack={pack} product={product} preview={preview} admin={false}/>
  </Dialog>
  const source = admin && orderedLinks(pack.links).find(link => link.label === 'Источник')
  if (!pack.draft) return <article className="pack-card pack-tile card" data-pack-id={pack.id} data-motion-path={hint} data-playable={playable || undefined}
    onPointerEnter={event => {
      if (playable && event.pointerType !== 'touch' && window.matchMedia('(prefers-reduced-motion: no-preference)').matches) setHovered(true)
    }}
    onMouseLeave={() => setHovered(false)}>
    <Dialog onOpenChange={open => {
      setHovered(false)
      onDetails(open ? pack.id : '')
    }}>
      <Media poster={pack.poster} path={preview} mime={pack.mime} first={first} onLoad={setPreviewUrl} playing={hovered || autoplay} />
      <DialogTrigger className="pack-details" aria-label={'Открыть «' + pack.title + '»'}>
        {pack.product && <span className="pack-product"><ProductLogo id={pack.product} />
          {!!qualities.length && <span className="pack-hover-quality">
            {qualities.slice(0, 2).join(' · ')}{qualities.length > 2 && ' +' + (qualities.length - 2)}
          </span>}
        </span>}
        <span className="pack-caption">{pack.title}</span>
        <span className="pack-meta">
          {product && <span>{product}</span>}
          {!!pack.categories.length && <span className="pack-primary">
            {pack.categories[0]}{pack.categories.length > 1 && ' +' + (pack.categories.length - 1)}
          </span>}
        </span>
      </DialogTrigger>
      <PackDetails data={data} bookmark={bookmark} pack={pack} product={product} preview={preview} previewUrl={previewUrl} admin={admin} />
    </Dialog>
    <PackQuickDownload pack={pack} />
    {bookmark}
    {admin && <>
      {source && <a className="pack-quick studio-source" href={source.url} target="_blank" rel="noopener noreferrer"
        title="Источник" aria-label={'Источник «' + pack.title + '»'}><ExternalLink size={16}/></a>}
      <span className="studio-meta">
        {pack.mime.startsWith('video/') && <><Film size={14}/><span>Видео</span></>}
        {pack.telegram && <Send size={14} aria-label="Из Telegram"/>}
        <Bookmark size={14} aria-label={saves}/>{pack.saves}
      </span>
      <PackForm previewUrl={previewUrl} data={data} pack={pack} done={done}/>
      <button className="pack-mark" aria-pressed={active} aria-label={label + ' «' + pack.title + '»'} title={label}
        disabled={change.isPending} onClick={() => change.mutate(!active)}>
        <Mark size={18}/>{!active && 'Скрыт'}
      </button>
    </>}
  </article>
  return <article className="pack-card card" data-motion-path={hint}>
    {admin && <PackForm previewUrl={previewUrl} data={data} pack={pack} done={done}/>}
    <Dialog>
      <DialogTrigger disabled={pack.draft} className="pack-open" aria-label={'Открыть ' + pack.title}>
        <Media poster={pack.poster} path={preview} mime={pack.mime} first={first} onLoad={setPreviewUrl} />
        {pack.mime.startsWith('video/') && <span className="pack-type"><Film size={14} />Видео</span>}
        <span className="pack-body">
          <span className="pack-source">{pack.product && <ProductLogo id={pack.product} />}{product || 'Без группы'}{pack.topic && ' · ' + pack.topic}
            {admin && pack.telegram && <Send size={14} aria-label="Из Telegram" />}</span>
          <span className="pack-name">
            <strong>{pack.title || 'Черновик'}</strong>
          </span>
          <span className="pack-types">{pack.categories.slice(0, 2).join(' · ')}
            {pack.categories.length > 2 && '  +' + (pack.categories.length - 2)}</span>
        </span>
      </DialogTrigger>
      <PackDetails pack={pack} product={product} preview={preview} previewUrl={previewUrl} admin={admin} />
    </Dialog>
  </article>
})

function watchWidth(notify: () => void) {
  const small = window.matchMedia('(max-width: 760px)')
  small.addEventListener('change', notify)
  return () => small.removeEventListener('change', notify)
}

export type LibraryControls = {
  search: ReactNode
  sort: ReactNode
  products: Record<string, string>
  product: string
  choose: (value: string) => void
  filters?: (sort: ReactNode) => ReactNode
  secondary: ReactNode
  selected: boolean
  clear: () => void
}

function LibraryToolbar({ tabs, layout, compact, view, controls }: {
  tabs: ReactNode; layout: ReactNode; compact: boolean; view: string; controls?: LibraryControls
}) {
  const product = controls?.product ?? 'all'
  const subscription = controls && <Choice icon={packProductIcon}
    label={compact ? product === 'all' ? 'Все подписки' : 'Подписка — ' + controls.products[product] : 'Подписка'}
    options={{ all: 'Все подписки', ...controls.products }} value={product} change={controls.choose}
    trigger={compact ? product === 'all' ? 'Все' : packProductIcon(product) : undefined}/>
  const sort = controls?.sort && <div className="library-sort-menu">{controls.sort}</div>
  const panel = controls && !controls.filters && !compact && <div className="library-options" data-product={product !== 'all'} data-category={controls.selected}>
    {subscription}
    {controls.secondary}
  </div>
  const category = compact && controls && <div className="library-category" data-active={controls.selected}>{controls.secondary}</div>
  const fields = controls && <div className="pack-filters catalog-filters">
    {controls.filters ? <LibraryTrack view={view} filters>
      {controls.search}
      {controls.filters(compact && sort)}
    </LibraryTrack> : <div className="pack-search">
      {controls.search}
      {compact && <>
        {sort}
        <div className="library-product" data-active={product !== 'all'}>{subscription}</div>
        {view === 'requests' && category}
        {layout}
      </>}
    </div>}
    {panel}
  </div>
  return <div className="library-toolbar">
    {compact && fields}
    <LibraryNavigation view={view} category={!controls?.filters && view !== 'requests' && category}>
      {tabs}
      {controls && <div className="library-view-tools">
        {!compact && sort}
        {panel}
        {!controls.filters && (product !== 'all' || controls.selected) && <button className="textlink" onClick={controls.clear}>Сбросить</button>}
        {(!compact || controls.filters) && layout}
      </div>}
    </LibraryNavigation>
    {!compact && fields}
  </div>
}

function LibraryNavigation({ children, view, category }: { children: ReactNode; view: string; category: ReactNode }) {
  return <div className="library-navigation">
    <LibraryTrack view={view}>{children}</LibraryTrack>
    {category}
  </div>
}

function LibraryTrack({ children, view, filters }: { children: ReactNode; view: string; filters?: boolean }) {
  const track = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = track.current
    if (!row) return
    const updateEdges = () => {
      row.toggleAttribute('data-left', row.scrollLeft > 1)
      row.toggleAttribute('data-right', row.scrollLeft + row.clientWidth < row.scrollWidth - 1)
    }
    const observer = new ResizeObserver(updateEdges)
    observer.observe(row)
    for (const child of row.children) observer.observe(child)
    row.addEventListener('scroll', updateEdges)
    function wheel(event: WheelEvent) {
      if (!row || event.ctrlKey || event.shiftKey || event.deltaX || !event.deltaY) return
      const before = row.scrollLeft
      row.scrollLeft += event.deltaY * (event.deltaMode === 1 ? 16 : 1)
      if (row.scrollLeft !== before) event.preventDefault()
    }
    row.addEventListener('wheel', wheel, { passive: false })
    const active = row.querySelector<HTMLElement>('.library-tabs [aria-pressed=true]')
    if (active) reveal(row, active)
    return () => {
      observer.disconnect()
      row.removeEventListener('scroll', updateEdges)
      row.removeEventListener('wheel', wheel)
    }
  }, [view])
  const drag = useRef<{ x: number; left: number; moved: boolean } | null>(null)
  return <div className={filters ? 'library-track library-filter-track' : 'library-track'} ref={track}
      onPointerDownCapture={e => {
        drag.current = null
        const row = e.currentTarget
        if (e.pointerType !== 'mouse' || e.button !== 0 || !row.contains(e.target as Node) || e.target instanceof HTMLInputElement) return
        if (row.scrollWidth > row.clientWidth) drag.current = { x: e.clientX, left: row.scrollLeft, moved: false }
        // Defer opening a select until click so a drag can start on its trigger.
        if ((e.target as Element).closest('[role=combobox]')) e.preventDefault()
      }}
      onPointerMove={e => {
        const start = drag.current
        if (!start || !(e.buttons & 1)) return
        const dx = e.clientX - start.x
        if (!start.moved && Math.abs(dx) < 5) return
        start.moved = true
        e.currentTarget.setPointerCapture(e.pointerId)
        e.currentTarget.scrollLeft = start.left - dx
      }}
      onPointerCancel={() => { drag.current = null }}
      onClickCapture={e => {
        if (drag.current?.moved && e.detail) { e.preventDefault(); e.stopPropagation() }
        drag.current = null
      }}
      onFocus={e => {
        if (e.currentTarget.contains(e.target) && e.target.matches(':focus-visible')) reveal(e.currentTarget, e.target)
      }}>
      {children}
    </div>
}

function reveal(row: HTMLElement, target: HTMLElement) {
  if (row.scrollWidth <= row.clientWidth) return
  const bounds = row.getBoundingClientRect()
  const item = target.getBoundingClientRect()
  const dx = Math.min(0, item.left - bounds.left - 24) || Math.max(0, item.right - bounds.right + 24)
  if (dx) row.scrollBy({ left: dx, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
}

function LayoutSwitch({ list, change }: { list: boolean; change: (value: boolean) => void }) {
  return <div className="pack-layout" role="group" aria-label="Вид библиотеки">
    <button aria-pressed={list} aria-label="Список" title="Список" onClick={() => change(true)}><List size={18}/></button>
    <button aria-pressed={!list} aria-label="Сетка" title="Сетка" onClick={() => change(false)}><LayoutGrid size={17}/></button>
  </div>
}

function LibraryVisibility({ enabled }: { enabled: boolean }) {
  const client = useQueryClient()
  const toast = useToast()
  const path = '/api/admin/library'
  const toggle = useMutation({
    mutationFn: () => post<{ enabled: boolean }>(path + '/visibility', { enabled: !enabled }),
    onSuccess: async result => {
      client.setQueryData<Library>([path], old => old && ({ ...old, visible: result.enabled }))
      toast(result.enabled ? 'Библиотека открыта пользователям' : 'Библиотека скрыта от пользователей')
      await Promise.all([path, '/api/library', '/api/me'].map(key => client.invalidateQueries({ queryKey: [key] })))
    },
    onError: error => toast(error.message),
  })
  return <button className="library-visibility" role="switch" aria-checked={enabled}
    disabled={toggle.isPending} onClick={() => toggle.mutate()}>
    <span aria-hidden="true" />Показать пользователям
  </button>
}

export function ContentLibrary({ admin = false, focus, requests }: { admin?: boolean; focus?: string; requests?: boolean }) {
  const { me } = useHub()
  if (!admin && !me.libraryVisible) return <ComingSoon section="library"/>
  return <AvailableLibrary admin={admin} focus={focus} requests={requests}/>
}

function watchScrollPosition(update: () => void) {
  window.addEventListener('scroll', update, { passive: true })
  window.addEventListener('resize', update)
  return () => {
    window.removeEventListener('scroll', update)
    window.removeEventListener('resize', update)
  }
}

function scrollToTop() {
  window.scrollTo({ top: 0, behavior: reduced() ? 'instant' : 'smooth' })
}

function LibraryBackToTop() {
  const visible = useSyncExternalStore(watchScrollPosition, () => window.scrollY > window.innerHeight, () => false)
  return visible ? (
    <button type="button" className="library-back-top" aria-label="Наверх" onClick={scrollToTop}>
      <ArrowUp size={22} aria-hidden="true" />
    </button>
  ) : null
}

const studioBatch = 36

function MoreStudioPacks({ load }: { load: () => void }) {
  const end = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!end.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) load()
    }, { rootMargin: '600px' })
    observer.observe(end.current)
    return () => observer.disconnect()
  }, [load])
  return <button className="secondary-button pack-more" ref={end} onClick={load}>Показать ещё</button>
}

function AvailableLibrary({ admin, focus, requests }: { admin: boolean; focus?: string; requests?: boolean }) {
  const router = useRouter()
  const [cache] = useState(() => new Map<string, Blob>())
  const closeFocus = () => router.replace('/library', { scroll: false })
  const { me, team } = useHub()
  const teamId = team?.id ?? ''
  const focused = useQuery({
    queryKey: ['/api/library', 'pack', me.telegramId, teamId, focus], refetchInterval: 60000, enabled: !!focus && !admin,
    queryFn: ({ signal }) => api<Library>('/api/library?pack=' + encodeURIComponent(focus!) + '&teamId=' + teamId, { signal }),
    retry: false,
  })
  const pending = useMutationState({
    filters: { mutationKey: ['/api/library', 'favorite', me.telegramId, teamId], status: 'pending' },
    select: mutation => [mutation.options.mutationKey![4] as string, mutation.state.variables as boolean] as const,
  })
  const favorites = new Map(pending)
  function withFavorite(pack: Pack) {
    const favorite = favorites.get(pack.id)
    if (favorite === undefined || favorite === pack.favorite) return pack
    return { ...pack, favorite, saves: Math.max(0, pack.saves + (favorite ? 1 : -1)) }
  }
  const direct = focused.data?.packs[0]
  const selected = direct && withFavorite(direct)
  const path = admin ? '/api/admin/library' : '/api/library'
  const studio = useData<Library>(path, 15000, admin)
  const [revision, reset] = useState(0)
  const [query, search] = useState('')
  const [product, choose] = useState('all')
  const [quality, setQuality] = useState('all')
  const [theme, setTheme] = useState('all')
  const [category, filter] = useState('all')
  const [view, switchView] = useState(requests ? 'requests' : 'all')
  const compact = useSyncExternalStore(watchWidth, () => window.innerWidth <= 760, () => false)
  const [layout, setLayout] = useState<boolean>()
  const list = layout ?? compact
  const [requestLayout, setRequestLayout] = useState<boolean>()
  const requestList = requestLayout ?? compact
  const layoutSwitch = view === 'requests'
    ? admin && <LayoutSwitch list={requestList} change={setRequestLayout}/>
    : <LayoutSwitch list={list} change={setLayout}/>
  const summary = useRequestSummary(admin)
  const [popular, sortBySaves] = useState(false)
  const only = view === 'saved'
  const recent = view === 'recent'
  const client = useQueryClient()
  const toast = useToast()
  const feed = useInfiniteQuery({
    enabled: !admin,
    ...libraryFeed(me.telegramId, teamId, {
      product, category, theme, quality, q: query, saved: only, sort: recent ? 'recent' : popular ? 'popular' : 'new',
    }, path),
    getNextPageParam: (last, pages) => last.more ? pages.length : undefined,
    placeholderData: (previous, source) => source?.queryKey[2] === me.telegramId &&
      source.queryKey[3] === teamId ? previous : undefined,
    refetchInterval: teamId ? 15000 : 60000,
  })
  const { isLoading, error, refetch } = admin ? studio : feed
  const data = admin ? studio.data : feed.data?.pages[0]
  const [details, setDetails] = useState('')
  const opened = selected?.id || details
  const recorded = useRef('')
  useEffect(() => {
    if (admin || recorded.current === opened) return
    recorded.current = opened
    if (!opened) return
    void post('/api/library/' + opened + '/view')
      .then(() => client.invalidateQueries({ queryKey: [path, 'recent', me.telegramId] }))
      .catch(() => toast('Не удалось сохранить просмотр'))
  }, [admin, client, opened, path, me.telegramId, toast])
  const filtered = !!query.trim() || [product, category, theme, quality].some(value => value !== 'all')
  const emptyHistory = recent && !filtered
  const modalOpen = !!focus || !!details && (admin || feed.data?.pages.some(page => page.packs.some(p => p.id === details)))
  // Filter and sort the full studio collection before mounting heavy preview cards.
  const [limit, setLimit] = useState(studioBatch)
  const loadMore = useCallback(() => setLimit(size => size + studioBatch), [])
  const { grid, playing } = useVisiblePreview(!modalOpen && view !== 'requests' && view !== 'draft', admin ? studio.data : feed.data?.pages, admin ? JSON.stringify([view, query, product, category, theme, quality, popular, limit]) : '')
  const animateGrid = useGridMotion(grid)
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
  const show = useCallback((view: string) => {
    if (view === 'requests' || window.scrollY > 0) {
      scrollToTop()
    }
    switchView(view); reset(n => n + 1); search(''); choose('all'); filter('all'); setTheme('all'); setQuality('all')
  }, [])
  const done = useCallback((draft: boolean) => show(draft ? 'draft' : 'all'), [show])
  if (isLoading) return <PageSkeleton />
  if (!data) return <main className="page"><ErrorState retry={refetch} message={error?.message} /></main>
  if (data.hidden) return <ComingSoon section="library"/>
  const products = Object.fromEntries(data.products.map(p => [p.id, p.name]))
  const term = query.trim().toLowerCase().replace(/ё/g, 'е')
  const words = /[.:/]/.test(term) && !/\s/.test(term) ? [term] : term.match(/[\p{L}\p{N}]+/gu) ?? [term]
  function matches(pack: Pack) {
    if (!term) return true
    const text = [pack.title, pack.topic, pack.product, products[pack.product], ...pack.categories, ...pack.links.map(link => link.url)]
      .join(' ').toLowerCase().replace(/ё/g, 'е')
    return words.every(word => text.includes(word))
  }
  const packs = new Map(feed.data?.pages.flatMap(page => page.packs.map(pack => [pack.id, pack] as const)))
  let favoriteCount = data.favoriteCount ?? 0
  for (const [id, value] of favorites) {
    const pack = packs.get(id) ?? (direct?.id === id ? direct : undefined)
    if (pack) favoriteCount += Number(value) - Number(pack.favorite)
  }
  const items = !admin ? [...packs.values()].map(withFavorite).filter(pack => !only || pack.favorite || pack.id === opened)
    : data.packs.filter(p => (view === 'draft' ? p.draft : !p.draft && (only ? !p.published : p.published)) &&
    (product === 'all' || p.product === product) && (category === 'all' || p.categories.includes(category)) &&
    (theme === 'all' || p.themes?.includes(theme)) && (quality === 'all' || packQualities(p.formats).includes(quality)) && matches(p))
  if (admin && popular && view !== 'draft') items.sort((a,b) => b.saves - a.saves)
  const visibleItems = admin ? items.slice(0, limit) : items
  const clearFilters = () => { choose('all'); filter('all'); setTheme('all'); setQuality('all') }
  const filters = (sort: ReactNode) => <LibraryFilters sort={sort} themes={data.themes ?? libraryThemes} categories={data.categories} products={products}
    qualities={packQualities(data.products.flatMap(p => allowedFormats(p.id)))}
    product={[product, choose]} category={[category, filter]} theme={[theme, setTheme]} quality={[quality, setQuality]}/>
  const sortMenu = !recent && view !== 'draft' && (compact ? <Choice label="Сортировка паков" value={popular ? 'popular' : 'new'}
        trigger={<>{popular ? <TrendingUp size={16}/> : <Clock size={15}/>}<span className="library-value">{popular ? 'Популярные' : 'Новые'}</span></>}
        options={{new: 'Новые', popular: 'Популярные'}} change={value => sortBySaves(value === 'popular')}
        icon={value => value === 'popular' ? <TrendingUp size={16}/> : <Clock size={15}/>}/>
    : <div className="pack-ranking" role="group" aria-label="Сортировка паков">
        <button aria-pressed={!popular} onClick={() => sortBySaves(false)}><Clock size={15}/>Новые</button>
        <button aria-pressed={popular} onClick={() => sortBySaves(true)}><TrendingUp size={16}/>Популярные</button>
      </div>)
  const tabs = <div className="library-tabs" role="group" aria-label="Разделы библиотеки">
      <button aria-pressed={view === 'all'} onClick={() => show('all')}><LayoutGrid size={16}/>{admin ? 'Опубликовано' : 'Все паки'} <span>{data.total ?? data.packs.filter(p => p.published).length}</span></button>
      {admin && <button aria-pressed={view === 'draft'} onClick={() => show('draft')}><Archive size={16}/>Буфер <span>{data.packs.filter(p => p.draft).length}</span></button>}
      <button aria-pressed={only} onClick={() => show('saved')}>
        {admin ? <EyeOff size={16}/> : <Bookmark size={16}/>}{admin ? 'Скрытые' : 'Избранное'}
        <span>{admin ? data.packs.filter(p => !p.draft && !p.published).length : Math.max(0, favoriteCount)}</span>
      </button>
      {!admin && <button aria-pressed={recent} onClick={() => show('recent')}><History size={16}/>Недавние</button>}
      <button aria-pressed={view === 'requests'} onClick={() => show('requests')}><Inbox size={16}/>{admin || compact ? 'Запросы' : <>
        <b className="library-request-full">{team ? 'Запросы команды' : 'Мои запросы'}</b>
        <b className="library-request-short">Запросы</b>
      </>}
        {admin && !!summary.data?.fresh && <span>{summary.data.fresh}</span>}
      </button>
    </div>
  const toolbar = (controls?: LibraryControls) =>
    <LibraryToolbar view={view} compact={compact} tabs={tabs} layout={layoutSwitch} controls={controls}/>
  const requestButton = !admin && <RequestForm key={teamId} data={data} product={product} topic={category === 'Photoshop' ? 'Шаблоны PSD' : undefined} onCreated={() => show('requests')}/>
  return <PreviewCache.Provider value={cache}><main className="page library" data-admin={admin}>
    <Heading title={admin ? <div className="library-title"><h1>Библиотека контента</h1>
      <LibraryVisibility enabled={!!data.visible}/></div> : <h1>Библиотека<span> контента</span></h1>} tools={!admin}>
      {admin ? <div className="library-admin">
        <GroupSettings data={data}/>
        <PackForm data={data} done={done}/>
      </div> : requestButton}
    </Heading>
    {focus && (selected
      ? <PackCard key={selected.id} pack={selected} product={products[selected.product]} data={data} path={path}
          admin={false} first autoplay={false} done={done} onDetails={setDetails} directClose={closeFocus}/>
      : <Dialog open onOpenChange={open => { if (!open) closeFocus() }}>
          <DialogContent className="pack-dialog" aria-describedby={undefined}>
            <DialogTitle>{focused.isPending ? 'Открываем пак…' : focused.isError ? 'Не удалось открыть пак' : 'Пак больше недоступен'}</DialogTitle>
            {focused.isError && <button className="secondary-button" onClick={() => focused.refetch()}>Повторить</button>}
          </DialogContent>
        </Dialog>)}
    {view !== 'requests' ? toolbar({
      search: <SearchBox key={revision} delay={admin ? 0 : 210} label={compact ? 'Поиск' : 'Название или ссылка'} value={query} change={search}/>,
      sort: sortMenu, filters, products, product, choose, secondary: null, selected: false, clear: clearFilters,
    }) : !admin && toolbar()}
    {admin && view === 'draft' && <BufferTools data={data}/>}
    {view === 'requests' ? <RequestList key={teamId + ':' + revision} data={data} admin={admin}
      list={requestList} compact={compact} toolbar={admin ? toolbar : undefined}/>
    : !data.products.length ? <EmptyState art="packs" title="Нет коллекций"
      description="Здесь появятся новые коллекции."
      action={<Link className="accent-button" href="/catalog">В каталог</Link>} /> : <>
      {!items.length && filtered ? <section className="card panel library-no-results">
        <FilmArt />
        <div role="status">
          <h3>Ничего не найдено</h3>
          <p>По этим фильтрам нет паков.</p>
        </div>
        <button className="secondary-button" onClick={() => show(view)}>
          <RotateCcw size={17}/> Сбросить фильтры
        </button>
      </section> : !items.length ? <EmptyState
        art={emptyHistory ? 'recent' : only && !admin ? 'favorites' : 'packs'}
        title={!(data.total ?? data.packs.length) ? 'Паков пока нет' :
        emptyHistory ? 'Здесь будут недавно просмотренные паки' :
        view === 'draft' && !data.packs.some(p => p.draft) ? 'Буфер пуст' :
        only ? admin ? 'Нет скрытых паков' : 'В избранном пока пусто' : 'Ничего не найдено'}
        description={!(data.total ?? data.packs.length) ? 'Здесь появятся материалы из подключённых коллекций.' :
          emptyHistory ? 'Открой карточку в библиотеке. Здесь сохраняются последние 24 пака.' :
          view === 'draft' ? 'Сохрани пак в буфер, чтобы вернуться к нему позже.' : only && !admin ? 'Нажми на закладку в карточке пака, чтобы сохранить его здесь.' : 'Попробуй изменить фильтры.'} />
        : <div ref={animateGrid} className="pack-grid" data-layout={list ? 'list' : 'grid'} aria-busy={!admin && feed.isPlaceholderData}>{visibleItems.map((pack, index) =>
          <PackCard autoplay={pack.id === playing} onDetails={setDetails} first={index === 0} key={pack.id + pack.mediaKey} pack={pack} product={products[pack.product]} data={data} done={done} admin={admin} path={path} />)}</div>}
      {!!items.length && !modalOpen && <WarmPreviews grid={grid}/>}
      {admin && items.length > limit && <MoreStudioPacks key={limit} load={loadMore}/>}
      {!admin && hasNextPage && <button className="secondary-button pack-more" ref={end} disabled={isFetching}
        onClick={() => void fetchNextPage({ cancelRefetch: false })}>
        {isFetchNextPageError ? 'Повторить загрузку' : isFetching ? 'Загрузка…' : 'Показать ещё'}
      </button>}
    </>}
    {!admin && me.permissions.includes('library.manage') && <Link className="textlink mt-5 inline-flex" href="/admin/library">Управление контентом</Link>}
  </main>{!modalOpen && <LibraryBackToTop />}</PreviewCache.Provider>
}
