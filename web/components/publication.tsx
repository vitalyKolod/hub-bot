import { StoryReader } from './update-stories'
import { Fragment, createElement, type ReactNode } from 'react'
import Image from 'next/image'
import { announcementLabel, linkAllowed, type MessageNode, type Photo, type Publication } from '@/lib/announcement'

function Picture({ photo, cover }: { photo: Photo; cover?: boolean }) {
  return <span className={cover ? 'news-cover' : 'news-image'}>
    <Image unoptimized width={800} height={400} src={photo.src} alt={photo.caption || 'Иллюстрация к публикации'} />
    {photo.caption && <span>{photo.caption}</span>}
  </span>
}

export function MessageBody({ nodes, picture: PhotoView = Picture }: {
  nodes: MessageNode[]
  picture?: React.ComponentType<{ photo: Photo }>
}) {
  function render(node: MessageNode, key: number): ReactNode {
    if (typeof node === 'string') return node
    if (node.tag === 'photo') return <PhotoView key={key} photo={node} />
    if (node.tag === 'br') return <br key={key} />
    const children = node.children.map(render)
    if (node.tag === 'a') return node.href && linkAllowed(node.href)
      ? <a key={key} href={node.href} target="_blank" rel="noopener noreferrer">{children}</a>
      : <Fragment key={key}>{children}</Fragment>
    if (['b','i','u','s','code','blockquote','ul','ol','li','div'].includes(node.tag))
      return createElement(node.tag, { key }, children)
    return null
  }
  return <>{nodes.map(render)}</>
}

export function PublicationBody({ content, title, update }: { content: Publication; title: string; update: boolean }) {
  if (update && content.stories?.length) return <StoryReader slides={content.stories} title={title}/>
  const blocks = {
    title: <div><small>{content.label || announcementLabel(update)}</small><h2>{title || 'Заголовок'}</h2></div>,
    message: <div className="news-text">{content.message.length ? <MessageBody nodes={content.message} /> : 'Текст сообщения'}</div>,
    cover: content.cover && <Picture photo={content.cover} cover={content.order[0] === 'cover'} />,
    buttons: content.buttons.length > 0 && <div className="news-buttons">
      {content.buttons.map(({ label, href }, i) => <a key={i} className="accent-button"
        href={linkAllowed(href) ? href : undefined} target="_blank" rel="noopener noreferrer">{label || 'Название кнопки'}</a>)}
    </div>,
  }
  return <div className="news-body">{content.order.map(k => <Fragment key={k}>{blocks[k]}</Fragment>)}</div>
}
