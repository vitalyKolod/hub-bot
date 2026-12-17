'use client'
import { useEffect } from 'react'
import { useParams } from 'next/navigation'
import { useTelegramContact } from '@/components/telegram-contact'

export default function TelegramRedirect() {
  const { id } = useParams<{id: string}>()
  const valid = /^[1-9]\d{0,15}$/.test(id) && Number.isSafeInteger(Number(id))
  const contact = useTelegramContact(Number(id), valid)
  const url = contact.data?.url
  useEffect(() => {
    if (url) window.location.replace(url)
  }, [url])
  return <main className="page">
    {!valid ? 'Контакт недоступен' : contact.error ? <div role="alert">
      <p>{contact.error.message}</p>
      <button className="textlink" onClick={()=>contact.refetch()}>Повторить</button>
    </div> : 'Открываем Telegram…'}
  </main>
}
