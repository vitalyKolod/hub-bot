'use client'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Bell, BellOff } from 'lucide-react'
import { api } from '@/lib/api'
import { post } from '@/lib/data'

type InstallEvent = Event & { prompt(): Promise<unknown> }
const InstallContext = createContext<InstallEvent | null>(null)
export function DeviceProvider({ children }: { children: ReactNode }) {
  const [install, offer] = useState<InstallEvent | null>(null)
  useEffect(() => {
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/hub-sw.js').catch(() => {})
    const capture = (event: Event) => {
      event.preventDefault()
      offer(event as InstallEvent)
    }
    const clear = () => offer(null)
    window.addEventListener('beforeinstallprompt', capture)
    window.addEventListener('appinstalled', clear)
    return () => {
      window.removeEventListener('beforeinstallprompt', capture)
      window.removeEventListener('appinstalled', clear)
    }
  }, [])
  return <InstallContext.Provider value={install}>{children}</InstallContext.Provider>
}

export function InstallApp() {
  const prompt = useContext(InstallContext)
  const [used, setUsed] = useState<InstallEvent | null>(null)
  if (!prompt || prompt === used) return null
  return <button className="secondary-button w-full" onClick={async () => {
    setUsed(prompt)
    await prompt.prompt()
  }}>Установить ХАБ на устройство</button>
}


export async function disablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return
  const worker = await navigator.serviceWorker.getRegistration()
  const current = await worker?.pushManager.getSubscription()
  if (!current) return
  await current.unsubscribe()
  await post('/api/push', { endpoint: current.endpoint, remove: true })
}

export function DeviceNotices() {
  const [enabled, set] = useState(false)
  const [message, show] = useState('')
  const [busy, lock] = useState(false)
  const supported = 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator
  useEffect(() => {
    if (supported) void navigator.serviceWorker.getRegistration()
      .then(reg => reg?.pushManager.getSubscription()).then(sub => set(!!sub)).catch(() => {})
  }, [supported])
  async function toggle() {
    lock(true)
    show('')
    try {
      if (enabled) {
        await disablePush()
        set(false)
        return
      }
      if (await Notification.requestPermission() !== 'granted')
        return show('Разреши уведомления для ХАБа в настройках браузера.')
      const { publicKey } = await api<{ publicKey: string | null }>('/api/push')
      if (!publicKey) return show('Уведомления пока не настроены на сервере.')
      await navigator.serviceWorker.register('/hub-sw.js')
      const worker = await navigator.serviceWorker.ready
      const sub = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey })
      try {
        await post('/api/push', sub.toJSON())
        set(true)
      } catch (error) {
        await sub.unsubscribe()
        throw error
      }
    } catch {
      show('Не удалось подключиться к службе уведомлений. Попробуй ещё раз.')
    } finally { lock(false) }
  }
  if (!supported) return null
  return <section className="notice-device">
    <button role="switch" aria-checked={enabled} onClick={toggle} disabled={busy}>
      {enabled ? <Bell size={17}/> : <BellOff size={17}/>}
      Уведомления на устройстве
      <span aria-hidden />
    </button>
    {message && <small role="status">{message}</small>}
  </section>
}
