'use client'
import { GraduationCap, Layers } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { NoticeCover } from './notice-card'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import './coming-soon.css'

export function ComingSoon({ section }: { section: 'learning' | 'library' }) {
  const router = useRouter()
  const library = section === 'library'
  const home = () => router.replace('/')
  return (
    <Dialog open onOpenChange={open => { if (!open) home() }}>
      <DialogContent showCloseButton={false} className="notice-card coming-soon" data-section={section}
        onOpenAutoFocus={event => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
        }}>
        <NoticeCover>{library ? <Layers /> : <GraduationCap />}</NoticeCover>
        <small>Раздел в разработке</small>
        <DialogTitle>{library ? 'Библиотека контента' : 'Обучение'}</DialogTitle>
        <DialogDescription>
          {library
            ? 'Скоро здесь можно будет скачивать фоны для песен, видео и шаблоны для служений. Любимые подборки можно будет сохранить в избранном.'
            : 'Скоро здесь появятся короткие видеоуроки о том, как создать команду, подключить подписку и настроить доступ для участников.'}
        </DialogDescription>
        <button className="accent-button" onClick={home}>На главную</button>
      </DialogContent>
    </Dialog>
  )
}
