'use client'
import { notFound, useParams } from 'next/navigation'
import { FlowButton } from '@/components/flow'
import { PageSkeleton, ErrorState } from '@/components/ui'
import { Reader } from '../reader'
import { useArticle } from '../use-article'

export default function GuideArticle() {
  const { slug } = useParams<{ slug: string }>()
  const { article, query } = useArticle(slug)
  if (query.isLoading) return <PageSkeleton />
  if (query.isError && !query.data) return <ErrorState retry={query.refetch} message={query.error.message} />
  if (!article) notFound()
  return <Reader article={article}>
    {slug === 'terms' && <FlowButton secondary label="Полный текст условий из бота" entry="legal" />}
    {slug === 'start' && <FlowButton secondary label="Вопросы о сервисе «ХАБ»" entry="faq_hub" />}
    {slug === 'payment' && <FlowButton secondary label="Способы оплаты в боте" entry="about_payment" />}
  </Reader>
}
