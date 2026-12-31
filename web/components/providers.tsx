'use client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Script from 'next/script'
import { useState, useSyncExternalStore } from 'react'
import { HubError } from '@/lib/api'
import { ToastProvider } from './toast'
import { initializeTelegramWebApp, telegramWebApp, telegramDiagnostics } from '@/lib/telegram'

const subscribe = () => () => {}
function launchedFromTelegram() {
  const params = new URLSearchParams(location.hash.slice(1))
  return params.has('tgWebAppData') || params.has('tgWebAppPlatform') || !!telegramWebApp()
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 0, refetchInterval: 15000, refetchOnWindowFocus: 'always',
            retry: (count, error) => count < 1 && !(error instanceof HubError && error.status === 408),
          },
        },
      }),
  )
  const loadTelegramSdk = useSyncExternalStore(subscribe, launchedFromTelegram, () => false)
  const initializeTelegram = () => {
    const telegram = telegramWebApp()
    console.info('[HUB Telegram] SDK ready', {
      loaded: Boolean(telegram),
      version: telegram?.version || 'unknown',
      platform: telegram?.platform || 'unknown',
      hasInitData: Boolean(telegram?.initData),
    })
    initializeTelegramWebApp()
    // Launch data in the URL already authenticated the initial request.
    if (telegram?.initData && telegramDiagnostics().launchInitDataLength === 0)
      void client.invalidateQueries({ queryKey: ['/api/me'] })
  }
  return (
    <>
      {loadTelegramSdk && (
        <Script
          src="https://telegram.org/js/telegram-web-app.js?63"
          strategy="afterInteractive"
          onReady={initializeTelegram}
        />
      )}
      <QueryClientProvider client={client}>
        <ToastProvider>{children}</ToastProvider>
      </QueryClientProvider>
    </>
  )
}
