'use client'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { api } from '@/lib/api'
import { telegramAppLink, telegramWebApp } from '@/lib/telegram'
import { useToast } from './toast'

const freshFor = 5000

export function useTelegramContact(id: number, enabled: boolean, ticket?: string) {
  const path = '/api/telegram/' + id + (ticket ? '?ticket=' + encodeURIComponent(ticket) : '')
  return useQuery({
    queryKey: [path], enabled, retry: false, refetchOnWindowFocus: false,
    staleTime: freshFor, refetchInterval: false,
    queryFn: async ({ signal }) => {
      const timeout = AbortSignal.timeout(6000)
      try {
        return await api<{ username?: string | null; url: string }>(path, { signal: AbortSignal.any([signal, timeout]) })
      } catch (error) {
        if (timeout.aborted) throw new Error('Telegram долго отвечает. Попробуй ещё раз.')
        throw error
      }
    },
  })
}

export function TelegramContact({ id, ticket, username, className = 'textlink', refresh = false, children }: {
  id: number; ticket?: string; username?: string; className?: string; refresh?: boolean; children?: React.ReactNode
}) {
  const contact = useTelegramContact(id, refresh, ticket)
  const toast = useToast()
  const opening = useRef(false)
  const [busy, setBusy] = useState(false)
  const [fallback, setFallback] = useState<string>()
  useEffect(() => {
    if (!fallback) return
    const reset = () => setFallback(undefined)
    const timer = window.setTimeout(reset, freshFor)
    document.addEventListener('visibilitychange', reset)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', reset)
    }
  }, [fallback])
  // Reuse only a recent ID lookup, never the username from the directory.
  const fresh = () => contact.isSuccess && Date.now() - contact.dataUpdatedAt < freshFor
  const prepare = () => {
    if (!fresh() && !contact.isFetching) void contact.refetch({ cancelRefetch: false })
  }
  const handle = contact.data?.username === undefined ? username : contact.data.username
  const web = fallback && contact.isSuccess && fallback === contact.data.url
  return <a className={className} href={web ? fallback : '/telegram/' + id + (ticket ? '?ticket=' + encodeURIComponent(ticket) : '')} target="_blank" rel="noreferrer"
    title={'Открыть Telegram · ID ' + id}
    onPointerEnter={prepare} onFocus={prepare} aria-busy={busy}
    onClick={async event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
      if (web && fresh()) {
        setFallback(undefined)
        return
      }
      event.preventDefault()
      if (opening.current) return
      opening.current = true
      try {
        const app = telegramWebApp()
        let url = fresh() ? contact.data?.url : undefined
        if (!url) {
          setBusy(true)
          const result = await contact.refetch({ cancelRefetch: false })
          if (result.error || !result.data) return toast(result.error?.message || 'Контакт недоступен')
          url = result.data.url
        }
        if (app?.initData && app.openTelegramLink) return app.openTelegramLink(url)
        const native = telegramAppLink(url)
        if (!native || web) return window.location.assign(url)
        setFallback(url)
        window.location.assign(native)
      } finally {
        opening.current = false
        setBusy(false)
      }
    }}>
    {busy ? 'Открываем…' : web ? 'Открыть через t.me' : children ?? <><span>{handle ? '@' + handle : 'Открыть Telegram'}</span><ExternalLink size={14}/></>}
  </a>
}
