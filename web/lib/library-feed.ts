import { api } from './api'
import type { Library } from '@/components/content-library'

type Filters = { product?: string; category?: string; theme?: string; quality?: string; q?: string; saved?: boolean; sort?: 'new' | 'popular' | 'recent' }

export function libraryFeed(telegramId: number, teamId: string, filters: Filters = {}, path = '/api/library') {
  const { product = 'all', category = 'all', theme = 'all', quality = 'all', q = '', saved = false, sort = 'new' } = filters
  const params = new URLSearchParams({
    teamId, product, category, theme, quality, q: q.trim().replace(/\s+/g, ' '), saved: String(saved), sort,
  }).toString()
  return {
    queryKey: [path, sort === 'recent' ? 'recent' : 'feed', telegramId, teamId, params],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }: { pageParam: number; signal: AbortSignal }) =>
      api<Library>(path + '?' + params + '&page=' + pageParam, { signal }),
    staleTime: 5000,
  }
}
