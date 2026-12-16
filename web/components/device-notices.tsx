'use client'
import { useEffect, useState } from 'react'
import { Bell, BellOff, Download } from 'lucide-react'
import { api } from '@/lib/api'
import { post } from '@/lib/data'

type Install = Event & { prompt: () => Promise<void> }
export function DeviceProvider() {
  useEffect(() => {
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/hub-sw.js').catch(() => {})
    const capture = (event: Event) => {
      event.preventDefault()
      install = event as Install
    }
    window.addEventListener('beforeinstallprompt', capture)
    return () => window.removeEventListener('beforeinstallprompt', capture)
  }, [])
  return null
}
let install: Install | undefined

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
  return <section className="grid gap-2 rounded-xl bg-white/5 p-3 text-sm">
    {supported && <button className="flex items-center gap-2 text-left font-semibold" onClick={toggle} disabled={busy}>
      {enabled ? <BellOff size={16}/> : <Bell size={16}/>}
      {busy ? 'Подождите…' : enabled ? 'Отключить на устройстве' : 'Включить на устройстве'}
    </button>}
    {supported && <small className="muted">Новости ХАБа и ответы поддержки</small>}
    {!window.matchMedia('(display-mode: standalone)').matches &&
      <button className="textlink" onClick={() => {
        if (install) { void install.prompt(); install = undefined }
        else show(/iPhone|iPad/.test(navigator.userAgent) ? 'В Safari нажми «Поделиться» → «На экран Домой». Затем открой ХАБ с иконки.' :
          'Открой ХАБ в Chrome или Edge и выбери «Установить приложение» в меню браузера.')
      }}><Download size={15}/> Установить ХАБ</button>}
    {message && <small role="status">{message}</small>}
  </section>
}
