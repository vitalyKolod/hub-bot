import { Lessons } from '@/components/lessons'

export default async function Page({ searchParams }: { searchParams: Promise<{ preview?: string; lesson?: string }> }) {
  const { preview, lesson } = await searchParams
  return <Lessons preview={preview === 'admin'} selected={lesson} />
}
