'use client'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Bell, BellOff, BellRing, CircleCheck, FolderCheck, Headphones } from 'lucide-react'
import { api, HubError } from '@/lib/api'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { NoticeCover } from './notice-card'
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

export function DeviceNotices({ promptFor }: { promptFor?: number }) {
  const promptKey = promptFor ? 'hub.push.offer.v1.' + promptFor : ''
  const [open, display] = useState(false)
  const [enabled, set] = useState(false)
  const [key, setKey] = useState<string | null>()
  const iphone = typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)
  const [message, show] = useState('')
  const [busy, lock] = useState(false)
  const supported = typeof window !== 'undefined' && 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator
  useEffect(() => {
    let live = true
    let timer: number
    const controller = new AbortController()
    if (!supported) return
    if (promptKey) {
      try {
        if (localStorage.getItem(promptKey) || Notification.permission === 'denied') return
      } catch { return }
    }
    void Promise.all([
      api<{ publicKey: string | null }>('/api/push', { signal: controller.signal }),
      navigator.serviceWorker.getRegistration().then(reg => reg?.pushManager.getSubscription()),
    ]).then(([config, sub]) => {
      if (!live) return
      setKey(config.publicKey)
      const bytes = sub?.options.applicationServerKey
      const currentKey = bytes && btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
      const active = !!sub && currentKey === config.publicKey && Notification.permission === 'granted'
      set(active)
      if (promptKey && config.publicKey && !active) {
        const offer = () => {
          if (!live) return
          if (document.hidden) {
            document.addEventListener('visibilitychange', offer, { once: true, signal: controller.signal })
            return
          }
          if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return
          try { if (!localStorage.getItem(promptKey)) display(true) } catch { /* Storage unavailable */ }
        }
        timer = window.setTimeout(offer, 900)
      }
      if (!config.publicKey) show('Уведомления пока не настроены на сервере.')
    }).catch(() => { if (live) show('Не удалось проверить настройки. Открой уведомления ещё раз.') })
    return () => { live = false; controller.abort(); clearTimeout(timer) }
  }, [supported, promptKey])
  function close() {
    if (busy) return
    try { localStorage.setItem(promptKey, '1') } catch { /* Current visit only */ }
    display(false)
  }
  async function toggle() {
    if (!key) return
    lock(true)
    show('')
    try {
      if (enabled) {
        await disablePush()
        set(false)
        return
      }
      const permission = await Notification.requestPermission()
      if (permission !== 'granted')
        return show(permission === 'denied' ? 'Разреши уведомления для ХАБа в настройках браузера.' : 'Запрос закрыт. Включить уведомления можно позже через колокольчик.')
      await navigator.serviceWorker.register('/hub-sw.js')
      const worker = await navigator.serviceWorker.ready
      const previous = await worker.pushManager.getSubscription()
      if (previous) await disablePush()
      const sub = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
      try {
        await post('/api/push', sub.toJSON())
        set(true)
      } catch (error) {
        await sub.unsubscribe()
        throw error
      }
    } catch (error) {
      if (error instanceof HubError) {
        show(error.status === 422 ? 'ХАБ не смог зарегистрировать это устройство. Попробуй другой браузер.' : error.message)
      } else {
        show('Браузер не смог подключиться к службе уведомлений. Проверь разрешения сайта и подключение к сети.')
      }
    } finally { lock(false) }
  }
  if (promptKey) return open ? <Dialog open onOpenChange={value => { if (!value) close() }}>
    <DialogContent className="notice-card push-offer" data-tone={enabled ? 'accepted' : undefined}
      showCloseButton={!busy} onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}>
      <NoticeCover>{enabled ? <CircleCheck/> : <BellRing/>}</NoticeCover>
      <DialogTitle>{enabled ? 'Уведомления включены' : 'Включить уведомления?'}</DialogTitle>
      <DialogDescription>{enabled
        ? 'ХАБ будет присылать уведомления на это устройство. Отключить их можно в меню колокольчика.'
        : 'Сообщим, когда пак будет готов, подписка активируется или поддержка ответит. Даже если ХАБ закрыт.'}</DialogDescription>
      {!enabled && !message && <div className="push-examples" aria-label="Примеры уведомлений">
        <div><FolderCheck size={18}/><span>Пак готов</span><small>сейчас</small></div>
        <div><Headphones size={18}/><span>Поддержка ответила</span><small>5 мин</small></div>
      </div>}
      {message && <p role="status" className="notice-reason">{message}</p>}
      {enabled || message && Notification.permission === 'denied'
        ? <button className="accent-button" onClick={close}>Понятно</button>
        : <>
          <button className="accent-button" onClick={toggle} disabled={busy}>
            <Bell size={17}/>{busy ? 'Подключаем…' : message ? 'Попробовать ещё раз' : 'Включить уведомления'}
          </button>
          <button className="notice-secondary" disabled={busy} onClick={close}>Не сейчас</button>
        </>}
    </DialogContent>
  </Dialog> : null
  if (!supported) return iphone ? <section className="notice-device">
    <small>Для уведомлений добавь ХАБ на экран «Домой» через меню «Поделиться» и открой его с иконки.</small>
  </section> : null
  return <section className="notice-device">
    <button role="switch" aria-checked={enabled} onClick={toggle} disabled={busy || !key}>
      {enabled ? <Bell size={17}/> : <BellOff size={17}/>}
      {busy ? 'Сохраняем…' : 'Уведомления на устройстве'}
      <span aria-hidden />
    </button>
    {message && <small role="status">{message}</small>}
  </section>
}
