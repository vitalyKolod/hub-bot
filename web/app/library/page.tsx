import { ContentLibrary } from '@/components/content-library'

export default async function Page({ searchParams }: { searchParams: Promise<{ pack?: string }> }) {
  const { pack } = await searchParams
  return <ContentLibrary focus={typeof pack === 'string' ? pack : undefined}/>
}
