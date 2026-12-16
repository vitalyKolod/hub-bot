'use client'
import { DeviceNotices } from './device-notices'
import Link from 'next/link'
import { Headphones, UserRoundPlus, Bell, CheckCheck, Megaphone, ArrowUpRight } from 'lucide-react'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useToast } from './toast'
import { post, useData } from '@/lib/data'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { ProductLogo } from './subscription-card'
import { paymentIcons, type PaymentStatus } from './payment-status'
import { ErrorState } from './ui'
type Notice = {
  title: string
  text: string
  href?: string
  admin?: boolean
  product?: string
  paymentStatus?: PaymentStatus
  time: string
  unread: boolean
}
type Feed = {
  unreadSupport: number
  pendingPayments: number
  items: Notice[]
  at: string
}
function useFeedPath() {
  return usePathname().startsWith('/admin') ? '/api/admin/inbox' : '/api/inbox'
}
const InboxContext = createContext<ReturnType<typeof useData<Feed>> | null>(null)
export function InboxProvider({ children }: { children: ReactNode }) {
  const feed = useData<Feed>(useFeedPath(), 30000)
  return <InboxContext.Provider value={feed}>{children}</InboxContext.Provider>
}
export function SupportCount() {
  const feed = useContext(InboxContext)?.data
  const n = feed?.unreadSupport
  return n ? (
    <span
      className="payment-count"
      aria-label={'Непрочитанных сообщений: ' + n}
    >
      {n}
    </span>
  ) : null
}
export function PaymentCount() {
  const count = useContext(InboxContext)?.data?.pendingPayments
  return count ? (
    <span className="payment-count" aria-label={'На проверке: ' + count}>
      {count}
    </span>
  ) : null
}
export function Inbox() {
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
  const feed = useContext(InboxContext)!
  const path = useFeedPath()
  const client = useQueryClient()
  const toast = useToast()
  const seen = useMutation({
    mutationFn: (feedPath: string) => post(feedPath + '/read', { at: feed.data?.at }),
    onSuccess: (_, feedPath) => client.invalidateQueries({ queryKey: [feedPath] }),
    onError: (e) => toast(e.message),
  })
  const rows = feed.data?.items || [],
    n = rows.filter((i) => i.unread).length
  return (
    <Dialog open={open} onOpenChange={set}>
      <DialogTrigger className="cart-link" aria-label="Уведомления">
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
        {open && <DeviceNotices />}
        {feed.error ? (
          <ErrorState retry={feed.refetch} />
        ) : !rows.length ? (
          <p className="notice-empty">
            <CheckCheck />
            {feed.isLoading ? 'Загрузка…' : 'Пока нет уведомлений'}
          </p>
        ) : (
          <>
            <button
              className="textlink notice-read"
              disabled={!n || seen.isPending}
              onClick={() => seen.mutate(path)}
            >
              <CheckCheck size={17} />
              {n ? 'Прочитать все' : 'Все прочитаны'}
            </button>
            <div className="notice-list">
              {rows.map((n, i) => {
                const Icon = n.paymentStatus && paymentIcons[n.paymentStatus]
                const body = (
                  <>
                    {n.product ? (
                      <ProductLogo id={n.product} />
                    ) : (
                      <span className="notice-icon">
                        {n.href?.includes('support') ? (
                          <Headphones size={18} />
                        ) : n.href?.includes('users') ? (
                          <UserRoundPlus size={18} />
                        ) : n.href ? (
                          <Bell size={18} />
                        ) : (
                          <Megaphone size={18} />
                        )}
                      </span>
                    )}
                    <div className="grow">
                      <small>
                        {n.admin ? 'CRM · ' : ''}
                        {new Date(n.time).toLocaleString('ru-RU', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </small>
                      <strong>
                        {Icon && <Icon size={15} />}
                        {n.title}
                      </strong>
                      <p className="whitespace-pre-wrap">{n.text}</p>
                    </div>
                    {n.unread && <i aria-label="Не прочитано" />}
                    {n.href && <ArrowUpRight size={17} />}
                  </>
                )
                return n.href ? (
                  <Link
                    data-payment={n.paymentStatus}
                    data-unread={n.unread}
                    className="row"
                    key={i}
                    href={n.href}
                    onClick={() => set(false)}
                  >
                    {body}
                  </Link>
                ) : (
                  <div data-unread={n.unread} key={i} className="row announcement">
                    {body}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
