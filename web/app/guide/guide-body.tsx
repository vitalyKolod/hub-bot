'use client'
import { MediaViewer } from '@/components/chat-media'
import { MessageBody } from '@/components/publication'
import type { Photo } from '@/lib/announcement'
import type { Section } from './articles'

function Screenshot({ photo }: { photo: Photo }) {
  return <span className="guide-picture">
    <MediaViewer guide kind="image" src={photo.src} name={photo.caption || 'Иллюстрация к инструкции'} />
    {photo.caption && <span>{photo.caption}</span>}
  </span>
}

export function GuideBody({ section }: { section: Section }) {
  return <div className="news-text guide-text"><MessageBody nodes={section.message} picture={Screenshot} /></div>
}
