'use client'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { createContext, useContext } from 'react'
import { api } from './api'
import type { Team, User, Product } from './types'
import { useToast } from '@/components/toast'
export const Workspace = createContext<{
  me: User
  teams: Team[]
  team?: Team
  select: (id: string) => void
  openCart: () => void
  busyProducts: string[]
} | null>(null)
export function useHub() {
  return useContext(Workspace)!
}
export function useData<T>(path: string, interval = 15000, enabled = true) {
  return useQuery({ enabled, queryKey: [path], queryFn: () => api<T>(path), staleTime: Math.min(interval, 3000), refetchInterval: interval })
}
export const productQuery = {
  queryKey: ['/api/products'],
  queryFn: () => api<Product[]>('/api/products'),
  staleTime: 60000,
}
export function useProducts() {
  return useQuery({ ...productQuery, refetchInterval: 60000 })
}
export function post<T>(path: string, body: unknown = {}) {
  return api<T>(path, { method: 'POST', body: JSON.stringify(body) })
}
export function useAction<T = unknown>(done?: (result: T) => void) {
  const client = useQueryClient(),
    toast = useToast()
  return useMutation({
    mutationFn: ({ path, body }: { path: string; body?: unknown }) => post<T>(path, body),
    onSuccess: async (result) => {
      await client.invalidateQueries()
      done?.(result)
    },
    onError: (error, { path }) => {
      // A decision may already be committed when Telegram delivery fails.
      if (path.startsWith('/api/admin/payments/') || path.endsWith('/invites') || path === '/api/invite')
        void client.invalidateQueries()
      toast(error.message)
    },
  })
}
export function date(value: string | null) {
  return value
    ? new Date(value).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : 'Без даты'
}
export function count(n: number, forms: string[]) {
  return (
    n + ' ' + forms[n % 100 > 10 && n % 100 < 15 ? 2 : n % 10 === 1 ? 0 : n % 10 > 1 && n % 10 < 5 ? 1 : 2]
  )
}
export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join('')
    .toUpperCase()
}

export function teamInitials(name: string) {
  const letters = name.split(/[\s·,]+/).flatMap((word) => word.match(/\p{L}/u) ?? [])
  if (!letters.length) return name.match(/\p{N}/u)?.[0] ?? '?'
  return (letters[0] + (letters.length > 1 ? letters[letters.length - 1] : '')).toUpperCase()
}
