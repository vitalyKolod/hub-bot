'use client'
import { useEffect, useState } from 'react'
import { Copy } from 'lucide-react'
import { useToast } from './toast'

export function Secret({ value }: { value: string }) {
  const [shown, show] = useState<string>()
  const toast = useToast()
  const visible = shown === value
  useEffect(() => {
    if (!visible) return
    const hide = () => show(undefined)
    const timer = setTimeout(hide, 30000)
    document.addEventListener('visibilitychange', hide)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [visible])
  return <span className="secret">
    <button type="button" className="spoiler" aria-expanded={visible}
      aria-label={visible ? 'Скрыть пароль' : 'Показать пароль'}
      onClick={() => show(visible ? undefined : value)}>{visible ? value : null}</button>
    <button type="button" className="card-tool" aria-label="Скопировать пароль" title="Скопировать пароль"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          toast('Пароль скопирован')
        } catch {
          show(value)
          toast('Выдели пароль и скопируй вручную')
        }
      }}><Copy /></button>
  </span>
}

export function Login({ value }: { value: string }) {
  const toast = useToast()
  return <span className="stream-login">Логин
    <button className="copy-id" type="button" aria-label="Скопировать логин" onClick={async () => {
      try {
        await navigator.clipboard.writeText(value)
        toast('Логин скопирован')
      } catch {
        toast('Выдели логин и скопируй вручную')
      }
    }}>{value} <Copy size={15} /></button>
  </span>
}
