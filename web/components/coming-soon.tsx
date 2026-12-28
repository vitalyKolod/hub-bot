'use client'
import { FeaturePoll } from './feature-preview'
import { SectionArt } from './empty-art'
import { Layers } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { NoticeCover } from './notice-card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import './coming-soon.css'

const previews = {
  library: {
    title: 'Библиотека контента',
    description: 'Скоро здесь можно будет скачивать фоны для песен, видео и шаблоны для служений. Любимые подборки можно будет сохранить в избранном.',
  },
  learning: {
    title: 'Обучение',
    description: 'Скоро здесь появятся короткие видеоуроки о том, как создать команду, подключить подписку и настроить доступ для участников.',
  },
  forum: {
    title: 'Форум',
    description: 'Скоро здесь можно будет задавать вопросы, обсуждать служение и делиться опытом с другими командами.',
  },
}

export function ComingSoon({ section }: { section: 'learning' | 'library' | 'forum' }) {
  const router = useRouter()
  const { title, description } = previews[section]
  const home = () => router.replace('/')
  return (
    <Dialog open onOpenChange={open => { if (!open) home() }}>
      <DialogContent showCloseButton={false} className="notice-card coming-soon" data-section={section}
        onOpenAutoFocus={event => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
        }}>
        {section === 'library' ? <NoticeCover><Layers/></NoticeCover> : <SectionArt kind={section}/>}
        <small>Раздел в разработке</small>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <FeaturePoll feature={section} />
        <button className="accent-button" onClick={home}>На главную</button>
      </DialogContent>
    </Dialog>
  )
}
