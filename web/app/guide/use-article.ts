'use client'
import { useData } from '@/lib/data'
import { articles, type Article } from './articles'

export function useArticle(slug: string) {
  const builtIn = articles.find(item => item.slug === slug)
  const query = useData<Article | null>('/api/guides/' + encodeURIComponent(slug), 60000, !!slug)
  const article = query.data ? { ...query.data, action: builtIn?.action } : builtIn
  return { query, article }
}
