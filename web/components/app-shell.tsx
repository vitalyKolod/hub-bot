'use client'
import { Inbox, InboxProvider } from './inbox'
import { ChatButton } from './support'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  History,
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
import { useState, useEffect } from 'react'
import { haptic, initializeTelegramWebApp, telegramWebApp } from '@/lib/telegram'
import { Workspace, useData, initials, useHub } from '@/lib/data'
import type { User, Team } from '@/lib/types'
import { ErrorState, PageSkeleton } from './ui'
const nav = [
  ['/', 'Главная', House],
  ['/teams', 'Команды', UsersRound],
  ['/subscriptions', 'Подписки', Layers3],
  ['/catalog', 'Каталог', LayoutGrid],
  ['/payments', 'Платежи', ReceiptText],
  ['/guide', 'Инструкции', BookOpen],
  ['/support', 'Поддержка', Headphones],
  ['/profile', 'Профиль', CircleUserRound],
  ['/admin', 'Админка', ShieldCheck],
] as const
const crmNav = [
  ['/admin', 'Обзор CRM', LayoutDashboard, ''],
  ['/admin/users', 'Пользователи', CircleUserRound, 'users.view'],
  ['/admin/teams', 'Команды', UsersRound, 'teams.view'],
  ['/admin/payments', 'Платежи', ReceiptText, 'payments.view'],
  ['/admin/support', 'Обращения', Headphones, 'support.view'],
  ['/admin/review', 'Проверки', ShieldCheck, 'requests.view'],
  ['/admin/logs', 'Журнал действий', History, 'logs'],
  ['/', 'В кабинет', House, ''],
] as const
function Brand() {
  return (
    <Link className="brand" href="/" aria-label="HUB">
      <Image src="/icons/hub.svg" width={34} height={34} alt="" unoptimized />
      <span>HUB</span>
      {process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_ALLOW_DEV_AUTH === 'true' && (
        <small className="demo">Демо</small>
      )}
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
function Navigation({ mobile = false, close }: { mobile?: boolean; close?: () => void }) {
  const { me } = useHub(),
    path = usePathname()
  if (!mobile && path.startsWith('/admin') && me.permissions.length)
    return (
      <nav className="links">
        {crmNav.map(([href, title, Icon, permission]) => {
          if (
            permission &&
            !(permission === 'logs'
              ? me.canReadLogs
              : me.permissions.includes(permission) ||
                (href === '/admin/review' && me.permissions.includes('streams.view')))
          )
            return null
          return (
            <Link
              key={href}
              href={href}
              aria-current={
                path === href || (href === '/admin/support' && path.startsWith('/admin/support/'))
                  ? 'page'
                  : undefined
              }
              onClick={close}
            >
              <Icon size={20} />
              {title}
            </Link>
          )
        })}
      </nav>
    )
  return (
    <nav className={mobile ? 'dock' : 'links'}>
      {nav.map(([href, label, Icon], i) => {
        if ((href === '/admin' && !me.permissions.length) || (mobile && i > 3 && href !== '/profile'))
          return null
        return (
          <Link
            key={href}
            href={href}
            aria-current={path === href || path.startsWith(href + '/') ? 'page' : undefined}
            onClick={() => {
              haptic()
              if (!mobile) close?.()
            }}
          >
            {mobile && href === '/profile' && me.avatarUrl ? (
              <Image alt="" unoptimized className="rounded-full" src={me.avatarUrl} width={21} height={21} />
            ) : (
              <Icon size={20} />
            )}
            {label}
          </Link>
        )
      })}
      {!mobile && (
        <a href={me.communityUrl} target="_blank" rel="noreferrer">
          <Radio size={20} />
          ХАБ Комьюнити
        </a>
      )}
    </nav>
  )
}
function Account() {
  const { me } = useHub()
  const name = me.fio || me.username || 'Профиль'
  return (
    <Link className="account" href="/profile">
      <span className="avatar">{initials(name)}</span>
      <div>
        <strong>{name}</strong>
        <small>{me.username ? '@' + me.username : 'Telegram'}</small>
      </div>
      <ChevronRight size={17} />
    </Link>
  )
}
export function CartLink() {
  const { team } = useHub()
  if (team?.viewerRole !== 'owner') return null
  return (
    <Link href="/cart" className="cart-link" aria-label="Корзина">
      <ShoppingCart size={21} />
      {!!team.cart.length && <b>{team.cart.length}</b>}
    </Link>
  )
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const me = useData<User>('/api/me'),
    teams = useData<Team[]>('/api/teams')
  const [id, select] = useState(''),
    [menu, setMenu] = useState(false)
  const pathname = usePathname(),
    router = useRouter()
  useEffect(() => {
    initializeTelegramWebApp()
  }, [])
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
  if (me.isLoading || teams.isLoading) return <PageSkeleton />
  if (!me.data || !teams.data || me.error?.message.startsWith('Сессия'))
    return (
      <main className="page">
        <Brand />
        <ErrorState
          message={me.error?.message || teams.error?.message}
          retry={() => {
            me.refetch()
            teams.refetch()
          }}
        />
      </main>
    )
  const team = teams.data.find((t) => t.id === id) || teams.data[0]
  return (
    <Workspace.Provider value={{ me: me.data, teams: teams.data, team, select }}>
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
                <SheetTitle>Меню HUB</SheetTitle>
                <Navigation close={() => setMenu(false)} />
                <div onClick={() => setMenu(false)}>
                  <Account />
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </header>
        <div className="workspace">{children}</div>
        <Navigation mobile />
        {!pathname.startsWith('/support') && !pathname.startsWith('/admin') && <ChatButton />}
      </InboxProvider>
    </Workspace.Provider>
  )
}
