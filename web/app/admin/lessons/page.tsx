import { Lessons } from '@/components/lessons'
import { LessonAdmin } from '@/components/lesson-admin'

export default async function Page({ searchParams }: { searchParams: Promise<{ edit?: string; preview?: string; lesson?: string }> }) {
  const params = await searchParams
  if (params.preview === 'admin') return <Lessons preview selected={params.lesson} />
  return <LessonAdmin initialEdit={params.edit} />
}
