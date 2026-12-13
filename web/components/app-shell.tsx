'use client'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import {
  CircleUserRound,
  Headphones,
  House,
  LayoutGrid,
  UsersRound,
  Layers3,
  ShoppingBag,
  ShieldCheck,
  BookOpen,
  ChevronRight,
  Menu,
  X,
  ReceiptText,
  ChevronDown,
  Radio,
} from 'lucide-react'
import { useState, useEffect, useRef } from 'react'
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
function Brand() {
  return (
    <Link className="brand" href="/" aria-label="HUB">
      <i />
      <i />
      <i />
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
    <label className="team-select">
      <UsersRound size={17} />
      <span>{team.name}</span>
      <ChevronDown size={16} />
      <select aria-label="Выбрать команду" value={team.id} onChange={(e) => select(e.target.value)}>
        {teams.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  )
}
function Navigation({ mobile = false, close }: { mobile?: boolean; close?: () => void }) {
  const { me } = useHub(),
    path = usePathname()
  return (
    <nav className={mobile ? 'dock' : 'links'}>
      {nav.map(([href, label, Icon], i) => {
        if ((href === '/admin' && !me.permissions.length) || (mobile && i > 3)) return null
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
            <Icon size={20} />
            {label}
          </Link>
        )
      })}
      {mobile ? (
        <button onClick={close}>
          <Menu size={21} />
          Ещё
        </button>
      ) : (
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
      <ShoppingBag size={20} />
      {!!team.cart.length && <b>{team.cart.length}</b>}
    </Link>
  )
}
export function AppShell({ children }: { children: React.ReactNode }) {
  const me = useData<User>('/api/me'),
    teams = useData<Team[]>('/api/teams')
  const [id, select] = useState(''),
    menu = useRef<HTMLDialogElement>(null)
  const pathname = usePathname(),
    router = useRouter()
  useEffect(() => {
    initializeTelegramWebApp()
    const header = document.querySelector('.mobile-header')
    let timer: number,
      last = window.scrollY
    function scroll() {
      if (Math.abs(window.scrollY - last) < 6) return
      last = window.scrollY
      header?.classList.toggle('away', last > 60)
      window.clearTimeout(timer)
      timer = window.setTimeout(() => header?.classList.remove('away'), 200)
    }
    window.addEventListener('scroll', scroll)
    return () => {
      window.removeEventListener('scroll', scroll)
      window.clearTimeout(timer)
    }
  }, [me.isSuccess, teams.isSuccess])
  useEffect(() => {
    menu.current?.close()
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
      <aside className="rail">
        <Brand />
        <Navigation />
        <Account />
      </aside>
      <header className="mobile-header">
        <Brand />
        <CartLink />
      </header>
      <div className="workspace">{children}</div>
      <Navigation mobile close={() => menu.current?.showModal()} />
      <dialog
        ref={menu}
        className="drawer"
        onClick={(e) => {
          if (e.target === menu.current) menu.current.close()
        }}
      >
        <div className="between">
          <Brand />
          <button className="icon-btn" aria-label="Закрыть" onClick={() => menu.current?.close()}>
            <X />
          </button>
        </div>
        <Navigation close={() => menu.current?.close()} />
        <Account />
      </dialog>
    </Workspace.Provider>
  )
}
