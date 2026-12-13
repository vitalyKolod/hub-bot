'use client'
import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { initials, useHub } from '@/lib/data'
import { fetchFile } from './flow'

// Leave network capacity for navigation and support while a directory page loads.
const queue: Array<() => void> = []
let active = 0
async function queuedPhoto(path: string, signal: AbortSignal) {
  if (active >= 4) await new Promise<void>((ready) => queue.push(ready))
  else active++
  try {
    signal.throwIfAborted()
    return await loadPhoto(path, signal)
  } finally {
    const next = queue.shift()
    if (next) next()
    else active--
  }
}

async function loadPhoto(path: string, signal: AbortSignal) {
  const file = await fetchFile(path, undefined, signal)
  if (!file.size || !file.type.startsWith('image/')) return null
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export function UserAvatar({ id, name, scope, size = 'normal' }: {
  scope?: string
  id?: number
  name?: string
  size?: 'small' | 'normal' | 'big'
}) {
  const { me } = useHub()
  const own = id === me.telegramId || (id === undefined && !name)
  const element = useRef<HTMLSpanElement>(null)
  const [visible, show] = useState(own)
  useEffect(() => {
    if (visible || !element.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        show(true)
        observer.disconnect()
      }
    }, { rootMargin: '180px' })
    observer.observe(element.current)
    return () => observer.disconnect()
  }, [visible])
  const [failed, setFailed] = useState<string>()
  const direct = own && me.avatarUrl !== failed ? me.avatarUrl : null
  const directory = me.permissions.includes('users.view')
  const path = own ? '/api/me/avatar' : directory ? '/api/admin/users/' + id + '/avatar' : scope
  const photo = useQuery({
    queryKey: ['telegram-photo', me.telegramId, path],
    enabled: !!path && visible && !direct && (own || !!id),
    queryFn: ({ signal }) => queuedPhoto(path!, signal),
    staleTime: (query) => query.state.data ? 'static' : 120000,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    retry: 1,
  })
  const src = direct || photo.data
  const label = own ? me.fio || me.username || 'Профиль' : name
  const width = size === 'big' ? 84 : size === 'small' ? 21 : 41
  return (
    <span ref={element} className={'avatar user-photo ' + (size === 'small' ? 'avatar-small' : size)} aria-hidden>
      {src && src !== failed ? (
        <Image src={src} width={width} height={width} alt="" unoptimized onError={() => setFailed(src)} />
      ) : initials(label || '') || 'Х'}
    </span>
  )
}
