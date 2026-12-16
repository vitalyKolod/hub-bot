import { ComingSoon } from '@/components/coming-soon'
import { ContentLibrary } from '@/components/content-library'

export default function Page() {
  return (
    <>
      <ContentLibrary />
      <ComingSoon section="library" />
    </>
  )
}
