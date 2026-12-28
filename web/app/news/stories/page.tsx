import { notFound } from 'next/navigation'
import { NewsFeed } from '@/components/news'
import { UpdateStories } from '@/components/update-stories'

export default function StoriesPreview() {
  if (process.env.NODE_ENV !== 'development') notFound()
  return <><NewsFeed/><UpdateStories/></>
}
