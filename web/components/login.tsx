'use client'
import { Snowfall, SnowSwitch } from './winter'
import { disablePush } from './device-notices'

import Link from 'next/link'
import Image from 'next/image'
import { useState, useEffect, useRef } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowUpRight, Clock3, CircleCheck, CircleX, LoaderCircle, LogOut, ShieldCheck } from 'lucide-react'
import { InputOTP, InputOTPGroup, InputOTPSlot } from './ui/input-otp'
import { Button } from './ui/button'
import { REGEXP_ONLY_DIGITS } from 'input-otp'
import { post } from '@/lib/data'
import { HubError } from '@/lib/api'
import { authHeader, telegramAppLink, telegramWebApp } from '@/lib/telegram'

type Challenge = { url: string; expiresAt: string; issued: boolean }
function refreshAccount(logout = false) {
  try {
    localStorage.setItem('hub.account.change', String(Date.now()))
  } catch {
    /* Private storage may be disabled. */
  }
  if (logout) window.location.replace('/')
  else window.location.reload()
}
export function Logout() {
  const signOut = useMutation({
    mutationFn: async () => {
      if (authHeader().startsWith('tma ')) {
        const app = telegramWebApp()
        if (!app?.close) throw new Error('Закрой ХАБ через меню Telegram.')
        app.close()
        return
      }
      await disablePush().catch(() => {})
      await post('/api/auth/logout')
      refreshAccount(true)
    },
  })
  return (
    <>
      <Button
        className="secondary-button decline w-full mt-5"
        disabled={signOut.isPending}
        onClick={() => signOut.mutate()}
      >
        <LogOut /> Выйти из «ХАБ»
      </Button>
      {signOut.error && <p role="alert">{signOut.error.message}</p>}
    </>
  )
}
function TelegramIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M21.86 3.64c.4.36.32 1.06.21 1.76L19.36 20c-.22 1.27-.88 1.52-1.95.86l-6.47-4.77c-1.04-.72-.46-1.44.11-2.03l6.16-5.73c.3-.29.45-.83-.29-.36l-8.6 5.57c-.73.47-1.41.54-2.35.24L2.2 12.57c-1.29-.42-1.18-1.05.2-1.64L20.16 3.6c.73-.27 1.32-.33 1.7.04Z" />
    </svg>
  )
}
function BrowserLogin() {
  const challenge = useQuery({
    queryKey: ['browser-login'],
    queryFn: () => post<Challenge>('/api/auth/start'),
    staleTime: Infinity,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
  })
  const [opened, open] = useState(false),
    [code, enter] = useState('')
  const [now, tick] = useState(() => Date.now())
  const submitting = useRef(false)
  const input = useRef<HTMLInputElement>(null)
  const check = useMutation({
    mutationFn: (code: string) => post('/api/auth/verify', { code }),
    onError: () => { submitting.current = false },
  })
  useEffect(() => {
    if (check.isError) {
      input.current?.focus({ preventScroll: true })
      input.current?.select()
    }
    if (!check.isSuccess) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const timer = setTimeout(() => refreshAccount(), reduced ? 350 : 900)
    return () => clearTimeout(timer)
  }, [check.isError, check.isSuccess])
  const reset = useMutation({
    mutationFn: () => post('/api/auth/cancel'),
    onSuccess: () => {
      enter('')
      open(false)
      check.reset()
      void challenge.refetch()
    },
  })
  const { data, refetch } = challenge
  const locked = check.isPending || check.isSuccess || reset.isPending
  const waiting = opened || data?.issued
  const seconds = data ? Math.max(0, Math.ceil((Date.parse(data.expiresAt) - now) / 1000)) : 0
  const expired = data && !check.isPending && !check.isSuccess && (seconds === 0 || (check.error instanceof HubError && check.error.status === 410))
  useEffect(() => {
    if (!data || expired) return
    if (!waiting) {
      const timer = setTimeout(
        () => void refetch(),
        Math.max(1000, Date.parse(data.expiresAt) - Date.now() + 500),
      )
      return () => clearTimeout(timer)
    }
    const id = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(id)
  }, [data, expired, waiting, refetch])
  if (expired)
    return (
      <>
        <h2>Время вышло</h2>
        <p>Запрос на вход больше не действует. Получи новый код в боте.</p>
        <Button className="signin-primary" disabled={reset.isPending} onClick={() => reset.mutate()}>
          Начать заново
        </Button>
        {reset.error && <p role="alert">{reset.error.message}</p>}
      </>
    )
  if (waiting && data)
    return (
      <form
        data-verification={check.status}
        onSubmit={(e) => {
          e.preventDefault()
          if (code.length !== 6 || locked || submitting.current) return
          submitting.current = true
          check.mutate(code)
        }}
      >
        <button
          type="button"
          className="signin-back"
          disabled={locked}
          onClick={() => reset.mutate()}
        >
          <ArrowLeft size={16} />
          Назад
        </button>
        <h2>Код из Telegram</h2>
        <div className="signin-instructions" id="code-hint">
          {check.error || reset.error ? (
            <p role="alert"><CircleX aria-hidden size={19}/>{check.error?.message || reset.error?.message}</p>
          ) : <p>Нажми «Старт» в боте ХАБ. Если ты впервые здесь, заверши регистрацию. Бот пришлёт шесть цифр.</p>}
        </div>
        <InputOTP
          ref={input}
          aria-describedby="code-hint"
          aria-invalid={check.isError}
          containerClassName="signin-code"
          pushPasswordManagerStrategy="none"
          aria-label="Код из Telegram"
          autoFocus
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          disabled={locked}
          pattern={REGEXP_ONLY_DIGITS}
          pasteTransformer={(text) => text.replace(/\D/g, '')}
          onChange={(v) => {
            if (submitting.current || reset.isPending) return
            enter(v)
            if (check.isError) check.reset()
          }}
        >
          <InputOTPGroup>
            {Array.from({ length: 6 }, (_, i) => (
              <InputOTPSlot key={i} index={i} />
            ))}
          </InputOTPGroup>
        </InputOTP>
        <Button
          type="submit"
          className="signin-primary"
          aria-live="polite"
          aria-busy={check.isPending}
          disabled={code.length !== 6 || locked}
        >
          {check.isSuccess ? <><CircleCheck aria-hidden/>Код подтверждён</> :
            check.isPending ? <><LoaderCircle aria-hidden/>Проверяем…</> : 'Войти в ХАБ'}
        </Button>
        <div className="between signin-time">
          <a href={data.url} target="_blank" rel="noreferrer">
            Открыть бота <ArrowUpRight size={15} />
          </a>
          <span>
            <Clock3 size={14} />
            {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
          </span>
        </div>
      </form>
    )
  return (
    <>
      <h2>Вход в ХАБ</h2>
      <p>Открой бот ХАБ и нажми «Старт». Бот пришлёт одноразовый код или поможет зарегистрироваться.</p>
      {challenge.error ? (
        <>
          <p role="alert">{challenge.error.message}</p>
          <Button className="signin-primary" onClick={() => challenge.refetch()}>
            Повторить
          </Button>
        </>
      ) : data && !challenge.isFetching ? (
        <Button className="signin-primary" asChild>
          <a
            href={data.url}
            rel="noreferrer"
            target="_blank"
            onClick={(e) => {
              if (Date.parse(data.expiresAt) <= Date.now()) {
                e.preventDefault()
                void challenge.refetch()
              } else {
                tick(Date.now())
                open(true)
                const native = telegramAppLink(data.url)
                if (native && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault()
                  window.location.assign(native)
                }
              }
            }}
          >
            <TelegramIcon />
            Войти через Telegram
          </a>
        </Button>
      ) : (
        <Button disabled className="signin-primary">
          Готовим вход…
        </Button>
      )}
      <small>
        <ShieldCheck size={16} /> Пароль не нужен
      </small>
    </>
  )
}
export function Login({ botUrl }: { botUrl?: string }) {
  const mini = authHeader() !== 'HubBrowser'
  return (
    <main className="signin">
      <section className="signin-art">
        <Snowfall />
        <SnowSwitch />
        <div className="brand">
          <Image src="/icons/hub.svg" width={38} height={38} alt="" unoptimized />
          <span>ХАБ</span>
        </div>
        <div className="signin-copy">
          <h1>
            Твой
            <br />
            <span>кабинет</span>
          </h1>
          <p>Команды, подписки и поддержка ХАБ в одном месте.</p>
        </div>
        <svg className="signin-wave" viewBox="0 0 800 360" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({ length: 48 }, (_, i) => (
            <path
              key={i}
              fill="none"
              stroke="currentColor"
              d={`M-12 ${140 + i * 4} C290 ${420 - i * 5} 425 ${-130 + i * 12} 818 ${98 + i * 3}`}
            />
          ))}
        </svg>
      </section>
      <div className="signin-side">
        <section className="signin-form">
          {mini ? (
            <>
              <h2>{botUrl ? 'Регистрация' : 'Вход через бота'}</h2>
              <p>
                {botUrl
                  ? 'Заполни профиль в боте, затем нажми «Веб-приложение» в главном меню.'
                  : 'Сессия истекла. Закрой это окно и открой ХАБ заново из меню бота.'}
              </p>
              {botUrl && (
                <Button asChild className="signin-primary">
                  <a href={botUrl}>
                    <TelegramIcon />
                    Перейти в бот
                  </a>
                </Button>
              )}
            </>
          ) : (
            <BrowserLogin />
          )}
        </section>
        <Link prefetch={false} className="signin-privacy muted text-sm hover:underline" href="/privacy">Политика конфиденциальности</Link>
      </div>
    </main>
  )
}
