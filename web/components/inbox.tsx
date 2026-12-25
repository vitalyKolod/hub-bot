'use client'
import dynamic from 'next/dynamic'
import type { Invitation } from './team-invitations'
import { DeviceNotices } from './device-notices'
import Link from 'next/link'
import { Headphones, FolderCheck, UsersRound, UserRoundPlus, PartyPopper, Bell, CheckCheck, Megaphone, ReceiptText } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { ProductLogo } from './subscription-card'
import { NoticeDialog, type CardNotice } from './notice-card'
import { usePathname, useRouter } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useToast } from './toast'
import { post, useData, useHub } from '@/lib/data'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { UserAvatar } from './user-avatar'
import { paymentIcons } from './payment-status'
import { ErrorState } from './ui'
const InvitationDialog = dynamic(() => import('./team-invitations').then(module => module.InvitationDialog))

type Notice = Partial<Invitation> & CardNotice & {
  id: string
  senderId?: number
  senderName?: string
  time: string
  unread: boolean
}
type Feed = {
  newSupport: number
  pendingPayments: number
  newRequestAuthors: number
  items: Notice[]
  at: string
}
function useFeedPath() {
  return usePathname().startsWith('/admin') ? '/api/admin/inbox' : '/api/inbox'
}
const OpenInvitation = createContext<(code: string) => void>(() => {})
const InboxContext = createContext<ReturnType<typeof useData<Feed>> | null>(null)
function useDismissNotice() {
  const client = useQueryClient()
  const toast = useToast()
  return useMutation({
    mutationFn: ({ id, path }: { id: string; path: string }) => post(path + '/read', { dismiss: id }),
    onSuccess: (_, { id, path }) => {
      client.setQueryData<Feed>([path], old => old && { ...old, items: old.items.filter(item => item.id !== id) })
    },
    onError: () => toast('Не удалось убрать уведомление'),
  })
}
const OpenCard = createContext<(notice: Notice) => void>(() => {})
type NoticeTarget = { path: string; id: string }
const Target = createContext<NoticeTarget | undefined>(undefined)
export function useNoticeTarget() {
  return useContext(Target)
}
function LiveNotice({ feed }: { feed: Feed }) {
  const last = useRef(feed)
  const [active, setActive] = useState<Notice>()
  useEffect(() => {
    const seen = new Set(last.current.items.map(item => item.id))
    last.current = feed
    const fresh = feed.items.find(item => item.unread && !seen.has(item.id))
    if (!fresh || document.hidden || document.querySelector('[role=dialog], [role=alertdialog]')) return
    const timer = window.setTimeout(() => setActive(fresh), 0)
    return () => window.clearTimeout(timer)
  }, [feed])
  useEffect(() => {
    if (!active) return
    const timeout = window.setTimeout(() => setActive(undefined), 4500)
    return () => window.clearTimeout(timeout)
  }, [active])
  if (!active || !feed.items.some(row => row.id === active.id && row.unread)) return null
  return <div key={active.id} className="live-notice" role="status">
    <button onClick={() => {
      setActive(undefined)
      const bell = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-inbox]')).find(el => el.offsetWidth)
      bell?.click()
    }}><Bell size={18}/><span>{active.title}</span></button>
  </div>
}

export function InboxProvider({ children, ready }: { children: ReactNode; ready: boolean }) {
  const path = useFeedPath()
  const pathname = usePathname()
  const feed = useData<Feed>(path, 15000)
  const { me, teams } = useHub()
  const router = useRouter()
  const dismissNotice = useDismissNotice()
  const [chosen, choose] = useState('')
  const [dismissed, dismiss] = useState<string[]>([])
  const [card, show] = useState<Notice | 'welcome' | null>(null)
  const [target, setTarget] = useState<NoticeTarget>()
  const [lastPath, setLastPath] = useState(pathname)
  if (lastPath !== pathname) {
    setLastPath(pathname)
    if (target && target.path !== pathname) setTarget(undefined)
  }
  const invites = feed.data?.items.filter((n): n is Notice & Invitation => !!n.inviteCode) || []
  const current = invites.find(n => n.inviteCode === chosen) ||
    invites.find(n => !dismissed.includes(n.inviteCode))
  const newest = feed.data?.items.find(i => i.unread && (i.kind || i.paymentStatus === 'accepted' || i.paymentStatus === 'rejected'))
  const welcome = !teams.length && !invites.length && !me.pendingInviteCode && !feed.data?.items.some(i => i.paymentStatus)
  const storageKey = 'hub.notice.' + me.telegramId
  function openCard(item: Notice) {
    try {
      const key = storageKey + '.latest'
      localStorage.setItem(key, String(Math.max(Number(localStorage.getItem(key)), Date.parse(item.time))))
    } catch { /* Manual access also works without storage. */ }
    show(item)
  }
  useEffect(() => {
    if (!ready || pathname !== '/' || !feed.data || current || card || (!welcome && !newest)) return
    const timer = window.setTimeout(() => {
      if (document.querySelector('[role="dialog"], [role="alertdialog"]') || document.hidden) return
      try {
        const key = storageKey + '.latest'
        if (welcome && !localStorage.getItem(storageKey + '.welcome')) {
          localStorage.setItem(storageKey + '.welcome', '1')
          if (newest) localStorage.setItem(key, String(Date.parse(newest.time)))
          show('welcome')
        } else if (newest && Date.parse(newest.time) > Number(localStorage.getItem(key))) {
          localStorage.setItem(key, String(Date.parse(newest.time)))
          show(newest)
        }
      } catch { /* Without storage keep notifications in the inbox. */ }
    }, 350)
    return () => clearTimeout(timer)
  }, [storageKey, welcome, newest, card, current, feed.data, pathname, ready])

  useEffect(() => {
    if (!target || target.path !== pathname) return
    const { id } = target
    let timer: number
    let row: HTMLElement | null
    function focus() {
      row = document.getElementById(id)
      if (!row) return
      observer.disconnect()
      window.clearTimeout(timer)
      row.scrollIntoView({ block: 'center', behavior: 'instant' })
      row.classList.add('notice-target')
      timer = window.setTimeout(() => setTarget(undefined), 2000)
    }
    const observer = new MutationObserver(focus)
    const frame = requestAnimationFrame(() => {
      observer.observe(document.body, { childList: true, subtree: true })
      timer = window.setTimeout(() => setTarget(undefined), 10000)
      focus()
    })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
      observer.disconnect()
      row?.classList.remove('notice-target')
    }
  }, [target, pathname])

  function close(read: boolean) {
    if (read && card && card !== 'welcome') dismissNotice.mutate({ id: card.id, path: card.admin ? '/api/admin/inbox' : '/api/inbox' })
    show(null)
  }
  function go(path: string, id?: string) {
    close(true)
    setTarget(id ? { path, id } : undefined)
    router.push(path, { scroll: !id })
  }
  return <InboxContext.Provider value={feed}>
    <Target.Provider value={target?.path === pathname ? target : undefined}>
      <OpenCard.Provider value={openCard}>
        <OpenInvitation.Provider value={choose}>{children}</OpenInvitation.Provider>
      </OpenCard.Provider>
    </Target.Provider>
    {feed.data && !card && !current && <LiveNotice key={path} feed={feed.data} />}
    {ready && feed.data && pathname === '/' && !card && !current &&
      <DeviceNotices key={me.telegramId} promptFor={me.telegramId}/>}
    {card ? <NoticeDialog item={card === 'welcome' ? undefined : card} close={close} go={go} /> :
      current && <InvitationDialog key={current.inviteCode} invitation={current} close={() => {
        dismiss(list => [...list, current.inviteCode])
        choose('')
      }} />}
  </InboxContext.Provider>
}
export function useSupportSeen(loaded: boolean) {
  const feed = useContext(InboxContext)?.data
  const path = useFeedPath()
  const client = useQueryClient()
  const at = loaded && feed?.newSupport ? feed.at : undefined
  useEffect(() => {
    if (!at) return
    const acknowledge = () => {
      if (document.visibilityState !== 'visible') return
      void post(path + '/read', { at, section: 'support' }).then(() => {
        client.setQueryData<Feed>([path], old => old?.at === at ? { ...old, newSupport: 0 } : old)
      }).catch(() => { /* The next inbox refresh retries while the list is visible. */ })
    }
    acknowledge()
    document.addEventListener('visibilitychange', acknowledge)
    return () => document.removeEventListener('visibilitychange', acknowledge)
  }, [at, client, path])
}

export function SupportCount() {
  const feed = useContext(InboxContext)?.data
  const path = usePathname()
  const n = path === '/support' || path === '/admin/support' ? 0 : feed?.newSupport
  return n ? (
    <span
      className="payment-count"
      aria-label={'Обращений с новыми сообщениями: ' + n}
    >
      {n}
    </span>
  ) : null
}
export function ContentCount() {
  const count = useContext(InboxContext)?.data?.newRequestAuthors
  const label = 'Пользователей с новыми запросами на загрузку: ' + count
  return count ? <span className="payment-count" aria-label={label} title={label}>{count}</span> : null
}
export function PaymentCount() {
  const count = useContext(InboxContext)?.data?.pendingPayments
  return count ? (
    <span className="payment-count" aria-label={'На проверке: ' + count}>
      {count}
    </span>
  ) : null
}
function noticeDay(time: string) {
  const date = new Date(time)
  const today = new Date()
  if (date.toDateString() === today.toDateString()) return 'Сегодня'
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return 'Вчера'
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric', month: 'long', year: date.getFullYear() === today.getFullYear() ? undefined : 'numeric',
  })
}

function NoticeContent({ item }: { item: Notice }) {
  const support = item.href?.includes('/support/')
  const registration = item.href?.includes('/users/')
  const Icon = item.paymentStatus ? item.admin ? ReceiptText : paymentIcons[item.paymentStatus]
    : item.inviteCode ? PartyPopper : registration ? UserRoundPlus : support ? Headphones
    : item.href?.startsWith('/library?pack=') ? FolderCheck : item.href?.startsWith('/teams/') ? UsersRound : item.href ? Bell : Megaphone
  return <>
    {item.senderId ? <span className="notice-person">
      <UserAvatar id={item.senderId} name={item.senderName || item.title}
        scope={'/api' + item.href + '/avatars/' + item.senderId} />
      <span><Headphones size={13} /></span>
    </span> : <span className="notice-symbol" data-kind={registration ? 'user' : item.paymentStatus}>
      <ProductLogo id={item.product} fallback={<Icon size={21} />} />
    </span>}
    <span className="notice-copy">
      <strong>{item.senderName || item.title}</strong>
      <span>{item.text}</span>
    </span>
    <span className="notice-stamp">
      {item.unread && <i aria-label="Не прочитано" />}
      <time dateTime={item.time}>{new Date(item.time).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</time>
    </span>
  </>
}

export function Inbox() {
  const [unreadOnly, filter] = useState(false)
  const [open, set] = useState(false)
  useEffect(() => {
    if (window.location.search === "?inbox=1") {
      const timer = window.setTimeout(() => {
        set(true)
        window.history.replaceState(null, '', window.location.pathname)
      }, 0)
      return () => clearTimeout(timer)
    }
  }, [])
  const showInvitation = useContext(OpenInvitation)
  const feed = useContext(InboxContext)!
  const path = useFeedPath()
  const client = useQueryClient()
  const toast = useToast()
  const seen = useMutation({
    mutationFn: (feedPath: string) => post(feedPath + '/read', { at: feed.data?.at }),
    onSuccess: (_, feedPath) => client.invalidateQueries({ queryKey: [feedPath] }),
    onError: (e) => toast(e.message),
  })
  const dismiss = useDismissNotice()
  const showCard = useContext(OpenCard)
  const rows = feed.data?.items || [],
    n = rows.filter((i) => i.unread).length
  const groups = new Map<string, Notice[]>()
  for (const item of rows) {
    if (unreadOnly && !item.unread) continue
    const day = noticeDay(item.time)
    if (!groups.has(day)) groups.set(day, [])
    groups.get(day)!.push(item)
  }
  const readable = rows.some(i => i.unread && !i.inviteCode)
  return (
    <Dialog open={open} onOpenChange={set}>
      <DialogTrigger data-inbox="" className="cart-link" aria-label="Уведомления">
        <Bell size={20} />
        {n > 0 && <b>{n}</b>}
      </DialogTrigger>
      <DialogContent className="inbox" aria-describedby={undefined}>
        <DialogTitle>
          <span className="notice-icon">
            <Bell />
          </span>
          Уведомления{n > 0 && <span className="notice-count">{n}</span>}
        </DialogTitle>
        <div className="notice-tabs">
          <button aria-pressed={!unreadOnly} onClick={() => filter(false)}>Все</button>
          <button aria-pressed={unreadOnly} onClick={() => filter(true)}>Непрочитанные</button>
          <button className="notice-read" aria-label="Прочитать все" disabled={!readable || seen.isPending}
            onClick={() => seen.mutate(path)}>
            <CheckCheck size={18} /><span>Прочитать все</span>
          </button>
        </div>
        {feed.error ? <ErrorState retry={feed.refetch} /> : !groups.size ? (
          <p className="notice-empty"><CheckCheck />
            {feed.isLoading ? 'Загрузка…' : unreadOnly ? 'Нет непрочитанных уведомлений' : 'Пока нет уведомлений'}
          </p>
        ) : (
          <div className="notice-list" key={String(unreadOnly)}>
            {Array.from(groups, ([day, items]) => <section key={day}>
              <h3>{day}</h3>
              {items.map(item => {
                const hide = () => dismiss.mutate({ id: item.id, path })
                const body = <NoticeContent item={item} />
                if (item.inviteCode) return <button key={item.id} className="notice-entry"
                  onClick={() => { set(false); showInvitation(item.inviteCode!) }}>{body}</button>
                if (item.paymentStatus || !item.href) return <button key={item.id} className="notice-entry"
                  data-payment={item.paymentStatus} onClick={() => { set(false); showCard(item) }}>{body}</button>
                return (
                  <Link key={item.id} href={item.href} className="notice-entry" data-payment={item.paymentStatus}
                    onClick={() => { hide(); set(false) }}>{body}</Link>
                )
              })}
            </section>)}
          </div>
        )}
        {open && <DeviceNotices />}
      </DialogContent>
    </Dialog>
  )
}
