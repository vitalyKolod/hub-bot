'use client'
import { useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { ListPagination } from './list-pagination'

type Page<T> = { items: T[]; total: number; size: number; openId?: string }

function pageOptions<T>(path: string, filter: string, page: number) {
  return {
    queryKey: [path, filter, page],
    queryFn: ({ signal }: { signal: AbortSignal }) => api<Page<T>>(path + '?page=' + page + '&' + filter, { signal }),
    staleTime: 5000,
  }
}

export function useListIntent() {
  const client = useQueryClient()
  return (href: string) => {
    const load = () => {
      if (href === '/admin/users' || href === '/admin/teams') {
        const path = '/api/admin/directory?kind=' + href.slice(7) + '&page=0&q=&group='
        void client.prefetchQuery({ queryKey: [path], queryFn: ({ signal }) => api(path, { signal }), staleTime: 15000 })
      } else if (href === '/payments' || href === '/admin/payments') {
        void client.prefetchQuery(pageOptions('/api' + href, 'status=&q=&focus=', 0))
      } else if (href === '/support' || href === '/admin/support') {
        const path = href === '/support' ? '/api/support/conversations' : '/api/admin/support'
        void client.prefetchQuery(pageOptions(path, 'q=&category=all&status=all', 0))
      }
    }
    return { onPointerEnter: load, onFocus: load }
  }
}

export function usePagedList<T>(path: string, filters: Record<string, string>, initialPage = 0) {
  const top = useRef<HTMLDivElement>(null)
  const filter = new URLSearchParams(filters).toString()
  const [position, move] = useState({ filter, page: initialPage })
  const page = position.filter === filter ? position.page : 0
  if (position.filter !== filter) move({ filter, page: 0 })
  const query = useQuery({
    ...pageOptions<T>(path, filter, page),
    refetchInterval: path.endsWith('support') || path.endsWith('conversations') ? 4000 : 20000,
    placeholderData: (data, old) => old?.queryKey[0] === path && old.queryKey[1] === filter ? data : undefined,
  })
  const pages = Math.max(1, Math.ceil((query.data?.total || 0) / (query.data?.size || 15)))
  const pagination = (pages > 1 || page > 0) && (
    <ListPagination page={page} pages={pages} onChange={next => {
      move({ filter, page: Math.min(next, pages - 1) })
      top.current?.scrollIntoView({ block: 'start' })
    }} />
  )
  return { query, pagination, top, page }
}
