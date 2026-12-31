'use client'
import { BackToTop } from './back-to-top'
import { ApplyAppearance } from './appearance'
import { Gestures } from './gestures'
import { SnowSwitch, Snowfall } from './winter'
import { useListIntent } from './paged-list'
import { useCartPreview } from '@/lib/cart'
import { HubError, api } from '@/lib/api'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ContentCount, Inbox, InboxProvider, PaymentCount, SupportCount } from './inbox'
import { UserAvatar } from './user-avatar'
import dynamic from 'next/dynamic'
import Link, { useLinkStatus } from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Search,
  ShieldCheck,
  LayoutDashboard,
  House,
  UsersRound,
  ShoppingCart,
  ChevronRight,
} from 'lucide-react'
import Image from 'next/image'
import { Combo } from './controls'
import { Sheet, SheetContent, SheetTitle } from './ui/sheet'
import { useState, useEffect, useRef } from 'react'
import { haptic, initializeTelegramWebApp, telegramWebApp } from '@/lib/telegram'
import { productQuery, Workspace, useData, useHub } from '@/lib/data'
import type { User, Team } from '@/lib/types'
import { ErrorState, PageSkeleton } from './ui'
import { cabinetGroups, sidebarGroups, type CabinetItem } from './sidebar'
import { nav, shortcuts, dockLabel } from './menu-items'
import { visibleCrmGroups, crmHome, crmGroups, canOpen, crmShortcuts, type CrmItem } from './crm-items'

const QuickSearch = dynamic(() => import('./quick-search'))
const Login = dynamic(() => import('./login').then(module => module.Login), { loading: () => <PageSkeleton /> })
const CartSheet = dynamic(() => import('./cart-sheet').then(module => module.CartSheet))

function isCrmPage(path: string, href: string) {
  return path === href || (href !== '/admin' && path.startsWith(href + '/'))
}

function Brand({ crm, close }: { crm: boolean; close?: () => void }) {
  const { me } = useHub()
  const content = (
    <>
      <b className="brand-mark"><Image src="/icons/hub.svg" width={34} height={34} alt="" unoptimized /></b>
      <span>ХАБ</span>
    </>
  )
  return <Link className="brand" href={crm ? crmHome(me) : '/'} onClick={close} prefetch={false}
    aria-label={crm ? 'ХАБ — на главную CRM' : 'ХАБ — в главное меню'}>{content}</Link>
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
  const intent = useListIntent()
  return (
    <>
      <nav className="links hub-links crm-links" aria-label="Меню CRM">

        <div className="hub-section">
          <Link prefetch={false} href="/admin/admins" onClick={close} aria-current={path.startsWith('/admin/admins') ? 'page' : undefined}>
            <ShieldCheck size={19} />{me.permissions.includes('admins.manage') ? 'Роли и доступ' : 'Мой доступ в CRM'}
          </Link>
        </div>
        {sidebarGroups<CrmItem>(visibleCrmGroups(me), me.crmSidebar).map(({ title, items }) => {
          return (
            <div className="hub-section" key={items[0].item[0]}>
              {title && <div className="hub-section-title">{title}</div>}
              {items.map(({ item: [key, , Icon], label }) => {
                const content = (
                  <>
                    <Icon size={19} />
                    {label}
                  </>
                )
                const current = isCrmPage(path, key)
                return (
                  <Link prefetch={false} key={key} href={key} {...intent(key)} onNavigate={() => activate(key)} aria-current={current ? 'page' : undefined} onClick={close}>
                    {content}
                    <NavigationPending />
                    {key === '/admin/support' && <SupportCount />}
                    {key === '/admin/payments' && <PaymentCount />}
                    {key === '/admin/library' && <ContentCount />}
                  </Link>
                )
              })}
            </div>
          )
        })}
      </nav>
      <div className="crm-return">
        <Link prefetch={false} href="/" onClick={close}>
          <ArrowLeft size={18} />
          В кабинет
        </Link>
      </div>
    </>
  )
}
function Navigation({ mobile = false, close, open }: { mobile?: boolean; close?: () => void; open?: () => void }) {
  const { me } = useHub(),
    path = usePathname()
  const [active, activate] = useActivePath()
  const intent = useListIntent()
  if (!mobile && path.startsWith('/admin') && me.permissions.length)
    return <CrmNavigation close={close} />
  function renderItem(item: CabinetItem, label: string) {
    const [href, , Icon] = item
    if (item[0] === 'community') return (
      <a key={href} className="hub-community" href={me.communityUrl} target="_blank" rel="noreferrer">
        <Icon size={20} />{label}
      </a>
    )
    return (
      <Link prefetch={false}
        key={href}
        href={href}
        {...intent(href)}
        onNavigate={() => activate(href)}
        aria-current={active === href || active.startsWith(href + '/') ? 'page' : undefined}
        onClick={() => {
          haptic()
          if (!mobile) close?.()
        }}
      >
        <Icon size={20} />
        <NavigationPending />
        {mobile ? dockLabel(item) : label}
        {href === '/support' && <SupportCount />}
      </Link>
    )
  }
  if (mobile && path.startsWith('/admin') && me.permissions.length)
    return <nav className="dock crm-dock" aria-label="Быстрый доступ CRM">
      {me.permissions.includes('overview.view') && <Link prefetch={false} href="/admin" onNavigate={() => activate('/admin')} aria-current={active === '/admin' ? 'page' : undefined}>
        <House size={20} />Главное
      </Link>}
      {crmShortcuts(me).map(item => {
        const [href, , Icon] = item
        return (
          <Link prefetch={false} key={href} href={href} {...intent(href)} onNavigate={() => activate(href)}
            aria-current={isCrmPage(active, href) ? 'page' : undefined}>
            <Icon size={20} />{dockLabel(item)}
            {href === '/admin/support' && <SupportCount />}
            {href === '/admin/payments' && <PaymentCount />}
            {href === '/admin/library' && <ContentCount />}
          </Link>
        )
      })}
      <button onClick={open} aria-haspopup="dialog" aria-label="Меню профиля"><UserAvatar size="small" />Меню</button>
    </nav>
  if (mobile)
    return <nav className="dock" aria-label="Быстрый доступ">
      {[nav[0], ...shortcuts(me)].map(item => renderItem(item, item[1]))}
      <button onClick={open} aria-label="Меню профиля" aria-haspopup="dialog"
        className={active.startsWith('/profile') ? 'profile-active' : undefined}>
        <UserAvatar size="small" />Меню
      </button>
    </nav>
  return (
    <nav className="links hub-links cabinet-links" aria-label="Меню ХАБ">
      <div className="cabinet-scroll">
      {close && <Account close={close} />}
      {sidebarGroups<CabinetItem>(cabinetGroups, me.sidebar).map(({ title, items }) => (
        <div key={items[0].item[0]} className="hub-section" role="group" aria-label={title || undefined}>
          {title && <div className="hub-section-title" aria-hidden="true">{title}</div>}
          {items.map(({ item, label }) => renderItem(item, label))}
        </div>
      ))}
      </div>
      {!!me.permissions.length && <div className="hub-section admin-menu">
        <Link href={crmHome(me)} onClick={close} prefetch={false}><LayoutDashboard size={20} />Админка</Link>
      </div>}
      <footer>
        <span>Разработка и сопровождение сервиса</span>
        <a href="https://t.me/vitaly_kolodchenko" target="_blank" rel="noreferrer">
          <UserAvatar name="Виталий Колодченко" scope="/api/developer/avatar" />
          <span><strong>Виталий Колодченко</strong><small>@vitaly_kolodchenko</small></span>
        </a>
      </footer>
    </nav>
  )
}

function Account({ crm = false, close }: { crm?: boolean; close?: () => void }) {
  const { me } = useHub()
  const name = me.fio || me.username || 'Профиль'
  const content = (
    <>
      <UserAvatar />
      <span className="account-name">
        <strong>{name}</strong>
        <small>{crm && me.crmRole ? me.crmRole.label : me.username ? '@' + me.username : 'Telegram'}</small>
      </span>
    </>
  )
  return crm ? <div className="account">{content}</div> : (
    <Link prefetch={false} className="account" href="/profile" onClick={close}>
      {content}
      <ChevronRight size={17} />
    </Link>
  )
}
export function CartLink() {
  const { team, openCart } = useHub()
  const path = usePathname()
  if (path.startsWith('/admin')) return null
  const disabled = team?.viewerRole !== 'owner'
  const count = disabled ? 0 : team.cart.length
  return (
    <button disabled={disabled} title={disabled ? 'Корзина доступна администратору команды' : undefined}
      data-cart-target onClick={openCart} aria-haspopup="dialog" className="cart-link" aria-label="Корзина">
      <ShoppingCart size={21} />
      {!!count && <b key={count}>{count}</b>}
    </button>
  )
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname()
  if (path.startsWith('/telegram/')) return children
  if (path === '/privacy' || path === '/about') return <>{children}<BackToTop /></>
  return <>
    {path === '/library' && <PageSkeleton persistent />}
    <AuthenticatedShell>{children}</AuthenticatedShell>
  </>
}
function MissingPage() {
  return <main className="page text-center">
    <h1 className="title">404</h1>
    <p className="mb-4">Страница не найдена</p>
    <Link prefetch={false} className="textlink" href="/">На главную</Link>
  </main>
}
function AuthenticatedShell({ children }: { children: React.ReactNode }) {
  const client = useQueryClient()
  const path = usePathname()
  const pendingVisit = useRef(true)
  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden) pendingVisit.current = true
      else if (pendingVisit.current) void client.invalidateQueries({ queryKey: ['/api/me'], exact: true })
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [client])
  const me = useQuery({
    queryKey: ['/api/me'],
    queryFn: async () => {
      try {
        const visit = pendingVisit.current && !document.hidden
        if (visit) pendingVisit.current = false
        const profile = api<User>(visit ? '/api/me?visit=1' : '/api/me')
        // Share in-flight requests with Cabinet on direct entry.
        const catalog = path === '/catalog' || path.startsWith('/catalog/') || path === '/subscriptions'
        if ((catalog || ['/', '/library', '/cart', '/teams'].includes(path)) && !client.getQueryData(['/api/me'])) {
          if (catalog) void client.prefetchQuery({ ...productQuery, retry: false })
          void client.prefetchQuery({
            queryKey: ['/api/teams'], queryFn: () => api<Team[]>('/api/teams'), retry: false, staleTime: 3000,
          })
        }
        return await profile
      } catch (error) {
        pendingVisit.current = true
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
  if (me.data && /^\/admin(?:\/|$)/.test(path) && ('restricted' in me.data ||
      ('permissions' in me.data && !me.data.permissions.length))) return <MissingPage/>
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
  const pathname = usePathname()
  const crm = pathname.startsWith('/admin')
  const teams = useData<Team[]>('/api/teams', 10000, !crm)
  const client = useQueryClient()
  useEffect(() => {
    if (pathname === '/') {
      const path = '/api/news?limit=1'
      void client.prefetchQuery({ queryKey: [path], queryFn: () => api(path), staleTime: 3000 })
    }
    if (pathname === '/catalog' || pathname.startsWith('/catalog/') || pathname === '/subscriptions') {
      void client.prefetchQuery(productQuery)
      return
    }
  }, [client, pathname])
  const [id, select] = useState(''),
    [menu, setMenu] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const searchButton = <button type="button" className="icon-btn search-launch" aria-label="Поиск по ХАБу"
    title="Поиск по ХАБу (Ctrl / ⌘ + K)" onClick={() => { setMenu(false); setSearchOpen(true) }}><Search size={18}/></button>
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyK' || e.altKey || e.repeat) return
      if (document.querySelector('[role=dialog], [role=alertdialog]')) return
      e.preventDefault()
      setSearchOpen(true)
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const [cartPath, setCartPath] = useState<string | null>(null)
  const [cartMounted, mountCart] = useState(false)
  const trigger = useRef<HTMLElement | null>(null)
  const router = useRouter()
  const restricted = crm && crmGroups.some(group => group.items.some(([href, , , permission]) =>
    href !== '/admin' && isCrmPage(pathname, href) && !canOpen(user, href, permission)))
  useEffect(() => {
    const tg = telegramWebApp(),
      back = () => menu ? setMenu(false) : router.back()
    if (!tg) return
    try {
      if (!tg.isVersionAtLeast('6.1')) return
      if (!menu && nav.some(([url]) => pathname === url)) tg.BackButton.hide()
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
  }, [pathname, router, menu])
  if (cartPath && cartPath !== pathname) setCartPath(null)
  function openCart() {
    mountCart(true)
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
      <InboxProvider ready={!!teams.data}>
        <ApplyAppearance />
        <Gestures />
        {searchOpen && <QuickSearch close={() => setSearchOpen(false)} />}
        <Snowfall />
        <aside className="rail">
          <Brand crm={crm} />
          {searchButton}
          <Account crm={crm} />
          <Navigation />
        </aside>
        <header className="mobile-header">
          <Brand crm={crm} />
          <div className="toolbar">
            {(pathname === '/catalog' || pathname.startsWith('/catalog/') || pathname === '/cart' || pathname === '/library') && <TeamSelect />}
            {searchButton}<SnowSwitch /><Inbox />
            <CartLink />
          </div>
        </header>
        <Sheet open={menu} onOpenChange={setMenu}>
          <SheetContent side="right" className="hub-menu" aria-describedby={undefined}>
            <SheetTitle className="sr-only">{crm ? 'Меню CRM' : 'Меню ХАБ'}</SheetTitle>
            {crm && <>
              <div className="menu-top"><Brand crm close={() => setMenu(false)} />{searchButton}</div>
              <Account crm close={() => setMenu(false)} />
            </>}
            <Navigation close={() => setMenu(false)} />
          </SheetContent>
        </Sheet>
        <div className="workspace">
          {!crm && !teams.data && !pathname.startsWith('/guide') && pathname !== '/forum' && pathname !== '/news' && !pathname.startsWith('/support') && pathname !== '/payments' ? (
            teams.isLoading ? <PageSkeleton /> : <main className="page">
              <ErrorState message={teams.error?.message} retry={teams.refetch} />
            </main>
          ) : restricted ? (
            <main className="page">
              <h1 className="title">Нет доступа к разделу</h1>
              <Link prefetch={false} className="textlink" href="/">
                В кабинет
              </Link>
            </main>
          ) : (
            children
          )}
        </div>
        {!restricted && ['/teams', '/payments', '/admin/users', '/admin/teams', '/admin/payments', '/admin/streams', '/admin/review'].includes(pathname) && <BackToTop />}
        <Navigation mobile open={() => setMenu(true)} />
        {!crm && team?.viewerRole === 'owner' && (cartMounted || pathname === '/cart') && (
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
