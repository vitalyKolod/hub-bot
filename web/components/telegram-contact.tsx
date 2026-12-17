'use client'
import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { api } from '@/lib/api'
import { telegramWebApp } from '@/lib/telegram'
import { useToast } from './toast'

export function useTelegramContact(id: number, enabled: boolean) {
  const path = '/api/telegram/' + id
  return useQuery({
    queryKey: [path], enabled, retry: false, refetchOnWindowFocus: false,
    queryFn: () => api<{ username?: string | null; url: string }>(path),
  })
}

export function TelegramContact({ id, username, className = 'textlink', refresh = false, children }: {
  id: number; username?: string; className?: string; refresh?: boolean; children?: React.ReactNode
}) {
  const contact = useTelegramContact(id, refresh)
  const toast = useToast()
  const handle = contact.data?.username === undefined ? username : contact.data.username
  return <a className={className} href={'/telegram/' + id} target="_blank" rel="noreferrer"
    title={'Открыть Telegram · ID ' + id}
    onClick={async event => {
      const app = telegramWebApp()
      if (!app?.initData) return
      event.preventDefault()
      if (contact.isFetching && !refresh) return
      const result = await contact.refetch({ cancelRefetch: false })
      if (result.error || !result.data) return toast(result.error?.message || 'Контакт недоступен')
      if (app.openTelegramLink) app.openTelegramLink(result.data.url)
      else window.location.assign(result.data.url)
    }}>
    {children ?? <><span>{handle ? '@' + handle : 'Открыть Telegram'}</span><ExternalLink size={14}/></>}
  </a>
}
