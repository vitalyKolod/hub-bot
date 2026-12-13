'use client'
import { FlowButton, CopyId, fetchFile } from './flow'
import { Dialog, DialogTitle, DialogTrigger, DialogContent } from './ui/dialog'
import { Login } from './login'
import { HubError, api } from '@/lib/api'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Inbox, InboxProvider, PaymentCount, SupportCount } from './inbox'
import { CartSheet } from './cart-sheet'
import { ChatButton } from './support'
import Link, { useLinkStatus } from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  ClipboardCheck,
  History,
  Inbox as InboxIcon,
  Mail,
  MonitorPlay,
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
import { productQuery, Workspace, useData, initials, useHub } from '@/lib/data'
import type { User, Team } from '@/lib/types'
import { ErrorState, PageSkeleton } from './ui'
const navGroups = [
  {
    title: 'Кабинет',
    items: [
      ['/', 'Главная', House],
      ['/teams', 'Команды', UsersRound],
      ['/subscriptions', 'Подписки', Layers3],
    ],
  },
  {
    title: 'Покупки',
    items: [
      ['/catalog', 'Каталог', LayoutGrid],
      ['/payments', 'Платежи', ReceiptText],
    ],
  },
  {
    title: 'Помощь и общение',
    items: [
      ['/guide', 'Инструкции', BookOpen],
      ['/support', 'Поддержка', Headphones],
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
const dockRoutes = new Set(['/', '/teams', '/subscriptions', '/catalog', '/profile'])
const crmGroups = [
  {
    title: '',
    items: [
      ['/admin', 'Обзор CRM', LayoutDashboard, ''],
      ['/admin/users', 'Пользователи', CircleUserRound, 'users.view'],
      ['/admin/teams', 'Команды', UsersRound, 'teams.view'],
      ['subscriptions', 'Подписки и цены', Layers3, 'subscriptions.view'],
      ['/admin/payments', 'Платежи', ReceiptText, 'payments.view'],
    ],
  },
  {
    title: 'Сервисы',
    items: [
      ['streams', 'Потоки ProPresenter', MonitorPlay, 'streams.view'],
      ['requests', 'Заявки на поток', InboxIcon, 'requests.view'],
      ['yandex', 'Яндекс 360', Mail, 'streams.view'],
    ],
  },
  {
    title: 'Управление',
    items: [
      ['/admin/review', 'Проверки', ClipboardCheck, 'requests.view'],
      ['/admin/support', 'Обращения', Headphones, 'support.view'],
      ['lessons', 'Уроки', BookOpen, 'tutorials.view'],
      ['admins', 'Администраторы', ShieldCheck, 'admins.view'],
      ['/admin/logs', 'Логи', History, 'logs'],
    ],
  },
] as const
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
function CrmNavigation({ close }: { close?: () => void }) {
  const { me } = useHub()
  const path = usePathname()
  return (
    <>
      <nav className="links hub-links crm-links" aria-label="Меню CRM">
        {crmGroups.map(({ title, items }) => {
          const visible = items.filter(([key, , , permission]) =>
            permission === 'logs'
              ? me.canReadLogs
              : !permission ||
                me.permissions.includes(permission) ||
                (key === '/admin/review' && me.permissions.includes('streams.view')),
          )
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
                if (!key.startsWith('/'))
                  return (
                    <FlowButton
                      key={key}
                      entry={key}
                      label={label}
                      trigger={<button type="button">{content}</button>}
                    />
                  )
                const current = path === key || (key !== '/admin' && path.startsWith(key + '/'))
                return (
                  <Link key={key} href={key} aria-current={current ? 'page' : undefined} onClick={close}>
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
      <div className="crm-return">
        <Link href="/" onClick={close}>
          <ArrowLeft size={18} />
          В кабинет
        </Link>
      </div>
    </>
  )
}
function Navigation({ mobile = false, close }: { mobile?: boolean; close?: () => void }) {
  const { me } = useHub(),
    path = usePathname()
  if (!mobile && path.startsWith('/admin') && me.permissions.length)
    return <CrmNavigation close={close} />
  function renderItem([href, label, Icon]: NavItem) {
    if (href === '/admin' && !me.permissions.length) return null
    if (mobile && href === '/profile' && path.startsWith('/admin') && me.permissions.length)
      return (
        <AdminAccount key={href}>
          <ProfileAvatar small />
          Профиль
        </AdminAccount>
      )
    return (
      <Link
        key={href}
        href={href}
        prefetch={href === '/admin' ? false : undefined}
        aria-current={path === href || path.startsWith(href + '/') ? 'page' : undefined}
        onClick={() => {
          haptic()
          if (!mobile) close?.()
        }}
      >
        {mobile && href === '/profile' ? (
          <ProfileAvatar small />
        ) : (
          <Icon size={20} />
        )}
        <NavigationPending />
        {label}
        {href === '/support' && <SupportCount />}
      </Link>
    )
  }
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

function AdminAccount({ children, className }: { children: React.ReactNode; className?: string }) {
  const { me } = useHub()
  const trigger = (
    <button className={className} aria-label="Профиль администратора">
      {children}
    </button>
  )
  if (me.permissions.includes('admins.view'))
    return <FlowButton entry="admins" label="Администраторы" trigger={trigger} />
  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>Мой доступ в CRM</DialogTitle>
        <strong>{me.fio || me.username}</strong>
        <CopyId value={String(me.telegramId)} />
        <p className="muted">
          У тебя нет доступа к списку администраторов. Чтобы изменить права, обратись к суперадмину.
        </p>
      </DialogContent>
    </Dialog>
  )
}
function ProfileAvatar({ small = false }: { small?: boolean }) {
  const { me } = useHub()
  const [failed, setFailed] = useState<string>()
  const size = small ? 21 : 41
  const src = me.avatarUrl
  if (src && src !== failed)
    return (
      <Image
        src={src}
        alt=""
        unoptimized
        width={size}
        height={size}
        className="shrink-0 rounded-full object-cover"
        onError={() => setFailed(src)}
      />
    )
  return (
    <span className={small ? 'avatar avatar-small' : 'avatar'} aria-hidden>
      {initials(me.fio || me.username || 'Профиль')}
    </span>
  )
}
function Account({ close }: { close?: () => void }) {
  const { me } = useHub(),
    path = usePathname()
  const name = me.fio || me.username || 'Профиль'
  const content = (
    <>
      <ProfileAvatar />
      <span className="account-name">
        <strong>{name}</strong>
        <small>{me.username ? '@' + me.username : 'Telegram'}</small>
      </span>
      <ChevronRight size={17} />
    </>
  )
  return path.startsWith('/admin') && me.permissions.length ? (
    <AdminAccount className="account">{content}</AdminAccount>
  ) : (
    <Link className="account" href="/profile" onClick={close}>
      {content}
    </Link>
  )
}
export function CartLink() {
  const { team, openCart } = useHub()
  if (team?.viewerRole !== 'owner') return null
  return (
    <button onClick={openCart} aria-haspopup="dialog" className="cart-link" aria-label="Корзина">
      <ShoppingCart size={21} />
      {!!team.cart.length && <b>{team.cart.length}</b>}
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
  const teams = useData<Team[]>('/api/teams', 10000)
  const client = useQueryClient()
  const [photo, setPhoto] = useState<string>()
  useEffect(() => {
    if (user.avatarUrl) return
    const controller = new AbortController()
    let url: string | undefined
    fetchFile('/api/me/avatar', undefined, controller.signal)
      .then((file) => {
        if (controller.signal.aborted || !file.size) return
        url = URL.createObjectURL(file)
        setPhoto(url)
      })
      .catch(() => {}) // Telegram may hide a profile photo. Keep the initials.
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [user.avatarUrl])
  useEffect(() => {
    void client.prefetchQuery(productQuery)
  }, [client])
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
  if (teams.isLoading) return <PageSkeleton />
  if (!teams.data)
    return (
      <main className="page">
        <Brand />
        <ErrorState message={teams.error?.message} retry={teams.refetch} />
      </main>
    )
  const team = teams.data.find((t) => t.id === id) || teams.data[0]
  const me = user.avatarUrl || !photo ? user : { ...user, avatarUrl: photo }
  return (
    <Workspace.Provider value={{ me, teams: teams.data, team, select, openCart }}>
      <InboxProvider>
        <aside className="rail">
          <Brand />
          <Navigation />
          <Account />
        </aside>
        <header className="mobile-header">
          <Brand />
          <div className="toolbar">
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
          {pathname.startsWith('/admin') && !user.permissions.length ? (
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
        {!pathname.startsWith('/support') && !pathname.startsWith('/admin') && <ChatButton />}
        {team?.viewerRole === 'owner' && (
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
