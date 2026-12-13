'use client'
import { CopyId } from './flow'
import { useCartPreview } from '@/lib/cart'
import { Dialog, DialogTitle, DialogTrigger, DialogContent } from './ui/dialog'
import { Login } from './login'
import { HubError, api } from '@/lib/api'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Inbox, InboxProvider, PaymentCount, SupportCount } from './inbox'
import { UserAvatar } from './user-avatar'
import { CartSheet } from './cart-sheet'
import Link, { useLinkStatus } from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ChartNoAxesCombined,
  ClipboardCheck,
  History,
  Inbox as InboxIcon,
  LayoutDashboard,
  CircleUserRound,
  Headphones,
  House,
  LayoutGrid,
  UsersRound,
  Layers3,
  ShoppingCart,
  ShieldCheck,
  BookOpen,
  ChevronRight,
  Menu,
  ReceiptText,
  Radio,
} from 'lucide-react'
import Image from 'next/image'
import { Combo } from './controls'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from './ui/sheet'
import { useState, useEffect, useRef } from 'react'
import { haptic, initializeTelegramWebApp, telegramWebApp } from '@/lib/telegram'
import { productQuery, Workspace, useData, useHub } from '@/lib/data'
import type { User, Team } from '@/lib/types'
import { ErrorState, PageSkeleton } from './ui'
const navGroups = [
  {
    title: 'Кабинет',
    items: [
      ['/', 'Главная', House],
      ['/teams', 'Команды', UsersRound],
      ['/support', 'Поддержка', Headphones],
    ],
  },
  {
    title: 'Покупки',
    items: [
      ['/catalog', 'Каталог', LayoutGrid],
      ['/cart', 'Корзина', ShoppingCart],
      ['/payments', 'Платежи', ReceiptText],
    ],
  },
  {
    title: 'Помощь и общение',
    items: [
      ['/guide', 'Инструкции', BookOpen],
    ],
    community: true,
  },
  {
    title: 'Аккаунт',
    items: [
      ['/profile', 'Профиль', CircleUserRound],
      ['/admin', 'Админка', ShieldCheck],
    ],
  },
] as const
type NavItem = (typeof navGroups)[number]['items'][number]
const nav = navGroups.flatMap<NavItem>((group) => group.items)
const dockRoutes = new Set(['/', '/teams', '/support', '/catalog', '/profile'])
function ProPresenterMark({ size }: { size: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 256 256">
      <rect width="256" height="256" rx="56" fill="#303030" />
      <path fill="currentColor" d="M89 78 57 71q-15-2-15 14v87q0 17 16 14l31-6q-6-4-6-15V94q0-11 6-16"/><path stroke="currentColor" fill="none" strokeWidth="10" d="M104 83 196 60q13-3 13 12v113q0 16-14 13l-91-23q-10-3-10-14V97q0-11 10-14Z"/>
    </svg>
  )
}
function YandexMark({ size }: { size: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 300 300">
      <circle fill="#303030" cx="150" cy="150" r="150" />
      <g fill="currentColor"><ellipse cx="50" cy="150" rx="28" ry="69"/><ellipse cx="150" cy="150" rx="51" ry="87"/><ellipse cx="250" cy="150" rx="28" ry="69"/></g>
    </svg>
  )
}
const crmGroups = [
  {
    title: '',
    items: [
      ['/admin', 'Обзор CRM', LayoutDashboard, ''],
      ['/admin/users', 'Пользователи', CircleUserRound, 'users.view'],
      ['/admin/teams', 'Команды', UsersRound, 'teams.view'],
      ['/admin/subscriptions', 'Подписки и цены', Layers3, 'subscriptions.view'],
      ['/admin/payments', 'Платежи', ReceiptText, 'payments.view'],
    ],
  },
  {
    title: 'Сервисы',
    items: [
      ['/admin/streams', 'Потоки ProPresenter', ProPresenterMark, 'streams.view'],
      ['/admin/requests', 'Заявки на поток', InboxIcon, 'requests.view'],
      ['/admin/yandex', 'Яндекс 360', YandexMark, 'streams.view'],
    ],
  },
  {
    title: 'Управление',
    items: [
      ['/admin/review', 'Проверки', ClipboardCheck, 'requests.view'],
      ['/admin/support', 'Обращения', Headphones, 'support.view'],
      ['/admin/lessons', 'Уроки', BookOpen, 'tutorials.view'],
      ['/admin/admins', 'Администраторы', ShieldCheck, 'admins.view'],
      ['/admin/logs', 'Логи', History, 'logs'],
    ],
  },
] as const
type CrmItem = (typeof crmGroups)[number]['items'][number]
const crmLinks = crmGroups.flatMap<CrmItem>(group => group.items)
const crmDock = [
  ['/admin', 'Главное', House, ''],
  ...['/admin/payments', '/admin/support', '/admin/review'].map(path => crmLinks.find(([href]) => href === path)!),
] as const

function isCrmPage(path: string, href: string) {
  return path === href || (href !== '/admin' && path.startsWith(href + '/'))
}

function canOpen(me: User, href: string, permission: string) {
  return permission === 'logs' ? me.canReadLogs : !permission || me.permissions.includes(permission) ||
    (href === '/admin/review' && me.permissions.includes('streams.view'))
}
function Brand() {
  return (
    <Link className="brand" href="/" aria-label="ХАБ">
      <Image src="/icons/hub.svg" width={34} height={34} alt="" unoptimized />
      <span>ХАБ</span>
    </Link>
  )
}
export function TeamSelect() {
  const { team, teams, select } = useHub()
  if (!team) return null
  return (
    <Combo
      label="Выбрать команду"
      options={Object.fromEntries(teams.map((t) => [t.id, t.name]))}
      value={team.id}
      change={select}
    >
      <UsersRound size={17} />
    </Combo>
  )
}
function NavigationPending() {
  const { pending } = useLinkStatus()
  return pending ? <span className="nav-pending" aria-hidden /> : null
}
function useActivePath() {
  const path = usePathname()
  const [target, activate] = useState<string>()
  const [origin, remember] = useState(path)
  if (origin !== path) {
    remember(path)
    activate(undefined)
  }
  useEffect(() => {
    if (!target) return
    const timer = setTimeout(() => activate(undefined), 10000)
    return () => clearTimeout(timer)
  }, [target])
  return [target || path, activate] as const
}
function CrmNavigation({ close }: { close?: () => void }) {
  const { me } = useHub()
  const [path, activate] = useActivePath()
  return (
    <>
      <nav className="links hub-links crm-links" aria-label="Меню CRM">
        {crmGroups.map(({ title, items }) => {
          const visible = items.filter(([href, , , permission]) => canOpen(me, href, permission))
          if (!visible.length) return null
          return (
            <div className="hub-section" key={title}>
              {title && <div className="hub-section-title">{title}</div>}
              {visible.map(([key, label, Icon]) => {
                const content = (
                  <>
                    <Icon size={19} />
                    {label}
                  </>
                )
                const current = isCrmPage(path, key)
                return (
                  <Link key={key} href={key} onNavigate={() => activate(key)} aria-current={current ? 'page' : undefined} onClick={close}>
                    {content}
                    <NavigationPending />
                    {key === '/admin/support' && <SupportCount admin />}
                    {key === '/admin/payments' && <PaymentCount />}
                  </Link>
                )
              })}
            </div>
          )
        })}
      </nav>
      {!close && <div className="crm-return">
        <Link href="/" onClick={close}>
          <ArrowLeft size={18} />
          В кабинет
        </Link>
      </div>}
    </>
  )
}
function Navigation({ mobile = false, close }: { mobile?: boolean; close?: () => void }) {
  const { me, team } = useHub(),
    path = usePathname()
  const [active, activate] = useActivePath()
  if (!mobile && path.startsWith('/admin') && me.permissions.length)
    return <CrmNavigation close={close} />
  function renderItem([href, label, Icon]: NavItem) {
    if (href === '/cart' && team?.viewerRole !== 'owner') return null
    if (href === '/admin' && !me.permissions.length) return null
    return (
      <Link
        key={href}
        href={href}
        prefetch={href === '/admin' ? false : undefined}
        onNavigate={() => activate(href)}
        aria-current={active === href || active.startsWith(href + '/') ? 'page' : undefined}
        onClick={() => {
          haptic()
          if (!mobile) close?.()
        }}
      >
        {mobile && href === '/profile' ? (
          <UserAvatar size="small" />
        ) : (
          <Icon size={20} />
        )}
        <NavigationPending />
        {label}
        {href === '/support' && <SupportCount />}
      </Link>
    )
  }
  if (mobile && path.startsWith('/admin') && me.permissions.length)
    return <nav className="dock crm-dock" aria-label="Быстрый доступ CRM">
      {crmDock.map(([href, label, Icon, permission]) => canOpen(me, href, permission) &&
        <Link key={href} href={href} onNavigate={() => activate(href)}
          aria-current={isCrmPage(active, href) ? 'page' : undefined}>
          <Icon size={20} />{label}
          {href === '/admin/support' && <SupportCount admin />}
          {href === '/admin/payments' && <PaymentCount />}
        </Link>
      )}
      <AdminAccount className={active === '/admin/admins' ? 'profile-active' : undefined}>
        <UserAvatar size="small" />Профиль
      </AdminAccount>
    </nav>
  if (mobile)
    return <nav className="dock">{nav.filter(([href]) => dockRoutes.has(href)).map(renderItem)}</nav>
  return (
    <nav className="links hub-links" aria-label="Меню ХАБ">
      {navGroups.map((group) => (
        <div key={group.title} className="hub-section" role="group" aria-label={group.title}>
          <div className="hub-section-title" aria-hidden="true">{group.title}</div>
          {group.items.map(renderItem)}
          {'community' in group && (
            <a href={me.communityUrl} target="_blank" rel="noreferrer">
              <Radio size={20} />
              ХАБ Комьюнити
            </a>
          )}
        </div>
      ))}
    </nav>
  )
}

function AdminAccount({ children, className, close }: { children: React.ReactNode; className?: string; close?: () => void }) {
  const { me } = useHub()
  const trigger = (
    <button className={className} aria-label="Профиль администратора">
      {children}
    </button>
  )
  if (me.permissions.includes('admins.view'))
    return <Link href="/admin/admins" onClick={close} className={className} aria-label="Администраторы">{children}</Link>
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Мой доступ в CRM</DialogTitle>
        <div className="flex items-center gap-2"><UserAvatar /><strong>{me.fio || me.username}</strong></div>
        <CopyId value={String(me.telegramId)} />
        <p className="muted">
          У тебя нет доступа к списку администраторов. Чтобы изменить права, обратись к суперадмину.
        </p>
      </DialogContent>
    </Dialog>
  )
}
function Account({ close }: { close?: () => void }) {
  const { me } = useHub(),
    path = usePathname()
  const name = me.fio || me.username || 'Профиль'
  const content = (
    <>
      <UserAvatar />
      <span className="account-name">
        <strong>{name}</strong>
        <small>{me.username ? '@' + me.username : 'Telegram'}</small>
      </span>
      <ChevronRight size={17} />
    </>
  )
  return path.startsWith('/admin') && me.permissions.length ? (
    <AdminAccount className="account" close={close}>{content}</AdminAccount>
  ) : (
    <Link className="account" href="/profile" onClick={close}>
      {content}
    </Link>
  )
}
export function CartLink() {
  const { team, openCart } = useHub()
  const path = usePathname()
  if (path.startsWith('/admin') || team?.viewerRole !== 'owner') return null
  const count = team.cart.length
  return (
    <button onClick={openCart} aria-haspopup="dialog" className="cart-link" aria-label="Корзина">
      <ShoppingCart size={21} />
      {!!count && <b>{count}</b>}
    </button>
  )
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const me = useQuery({
    queryKey: ['/api/me'],
    queryFn: async () => {
      try {
        return await api<User>('/api/me')
      } catch (error) {
        if (error instanceof HubError && error.status === 403 && !error.botUrl)
          return { restricted: true as const }
        if (error instanceof HubError && (error.status === 401 || error.botUrl))
          return { login: true as const, botUrl: error.botUrl }
        throw error
      }
    },
    refetchInterval: (query) => (query.state.data && !('login' in query.state.data) ? 15000 : false),
    retry: false,
  })
  useEffect(() => {
    const sync = (e: StorageEvent) => {
      if (e.key === 'hub.account.change') window.location.reload()
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  useEffect(() => {
    initializeTelegramWebApp()
  }, [])
  if (me.isLoading) return <PageSkeleton />
  if (me.data && 'restricted' in me.data)
    return (
      <main className="page">
        <h1 className="title">ХАБ</h1>
        <p>Веб-версия пока доступна только администраторам.</p>
      </main>
    )
  if (me.data && 'login' in me.data) return <Login botUrl={me.data.botUrl} />
  if (!me.data)
    return (
      <main className="page">
        <ErrorState retry={me.refetch} message={me.error?.message} />
      </main>
    )
  return (
    <Cabinet key={me.data.telegramId} user={me.data}>
      {children}
    </Cabinet>
  )
}
function Cabinet({ user, children }: { user: User; children: React.ReactNode }) {
  const crm = usePathname().startsWith('/admin')
  const teams = useData<Team[]>('/api/teams', 10000, !crm)
  const client = useQueryClient()
  useEffect(() => {
    if (!crm) void client.prefetchQuery(productQuery)
  }, [client, crm])
  const [id, select] = useState(''),
    [menu, setMenu] = useState(false)
  const [cartPath, setCartPath] = useState<string | null>(null)
  const trigger = useRef<HTMLElement | null>(null)
  const pathname = usePathname(),
    router = useRouter()
  useEffect(() => {
    const tg = telegramWebApp(),
      back = () => router.back()
    if (!tg) return
    try {
      if (!tg.isVersionAtLeast('6.1')) return
      if (nav.some(([url]) => pathname === url)) tg.BackButton.hide()
      else {
        tg.BackButton.show()
        tg.BackButton.onClick(back)
      }
    } catch {
      return
    }
    return () => {
      try {
        tg.BackButton.offClick(back)
      } catch {}
    }
  }, [pathname, router])
  if (cartPath && cartPath !== pathname) setCartPath(null)
  function openCart() {
    trigger.current = document.activeElement as HTMLElement | null
    setCartPath(pathname)
  }
  function closeCart() {
    setCartPath(null)
    if (pathname === '/cart') router.replace('/catalog', { scroll: false })
  }
  const selected = teams.data?.find((t) => t.id === id) || teams.data?.find((t) => t.viewerRole === 'owner') || teams.data?.[0]
  const { team, busy: busyProducts } = useCartPreview(selected)
  return (
    <Workspace.Provider value={{ me: user, teams: teams.data || [], team, select, openCart, busyProducts }}>
      <InboxProvider>
        <aside className="rail">
          <Brand />
          <Navigation />
          <Account />
        </aside>
        <header className="mobile-header">
          {crm ? <Link className="cabinet-return" href="/"><ArrowLeft size={17} />В кабинет</Link> : <Brand />}
          <div className="toolbar">
            {!crm && user.permissions.length > 0 && (
              <Link className="icon-btn" href="/admin" aria-label="Открыть CRM" title="Открыть CRM">
                <ChartNoAxesCombined size={21} />
              </Link>
            )}
            <Inbox />
            <CartLink />
            <Sheet open={menu} onOpenChange={setMenu}>
              <SheetTrigger className="icon-btn" aria-label="Меню">
                <Menu size={21} />
              </SheetTrigger>
              <SheetContent
                onOpenAutoFocus={(e) => {
                  e.preventDefault()
                  ;(e.target as HTMLElement).focus()
                }}
                aria-describedby={undefined}
                side="right"
              >
                <SheetTitle>{pathname.startsWith('/admin') ? 'Меню CRM' : 'Меню ХАБ'}</SheetTitle>
                <Navigation close={() => setMenu(false)} />
                <Account close={() => setMenu(false)} />
              </SheetContent>
            </Sheet>
          </div>
        </header>
        <div className="workspace">
          {!crm && !teams.data ? (
            teams.isLoading ? <PageSkeleton /> : <main className="page">
              <ErrorState message={teams.error?.message} retry={teams.refetch} />
            </main>
          ) : crm && !user.permissions.length ? (
            <main className="page">
              <h1 className="title">Нет доступа к CRM</h1>
              <Link className="textlink" href="/">
                В кабинет
              </Link>
            </main>
          ) : (
            children
          )}
        </div>
        <Navigation mobile />
        {!crm && team?.viewerRole === 'owner' && (
          <CartSheet
            key={team.id}
            team={team}
            open={cartPath === pathname || pathname === '/cart'}
            close={closeCart}
            trigger={trigger}
          />
        )}
      </InboxProvider>
    </Workspace.Provider>
  )
}
