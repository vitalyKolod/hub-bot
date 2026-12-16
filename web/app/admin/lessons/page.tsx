import { LessonAdmin } from '@/components/lesson-admin'

export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  return <LessonAdmin initialEdit={(await searchParams).edit} />
}
