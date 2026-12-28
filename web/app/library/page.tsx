import { ContentLibrary } from '@/components/content-library'

export default async function Page({ searchParams }: { searchParams: Promise<{ pack?: string; requests?: string }> }) {
  const { pack, requests } = await searchParams
  return <ContentLibrary requests={requests === '1'} focus={typeof pack === 'string' ? pack : undefined}/>
}
