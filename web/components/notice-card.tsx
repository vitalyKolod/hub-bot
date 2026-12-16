'use client'
import Image from 'next/image'
import { BellRing, Megaphone, ReceiptText } from 'lucide-react'
import type { ReactNode } from 'react'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { ProductLogo } from './subscription-card'
import { paymentIcons, type PaymentStatus } from './payment-status'
import { PublicationBody } from './publication'
import type { Publication } from '@/lib/announcement'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/lib/api'
import { useHub } from '@/lib/data'

export type AnnouncementKind = 'update' | 'broadcast'
export type CardNotice = {
  title: string
  text: string
  kind?: AnnouncementKind
  paymentStatus?: PaymentStatus
  product?: string
  teamId?: string
  publicationId?: string
  paymentId?: string
  rejectionReason?: string
  href?: string
  admin?: boolean
}

export function NoticeCover({ children }: { children?: ReactNode }) {
  return <div className="notice-cover" aria-hidden><span>
    {children ?? <Image src="/icons/hub.svg" alt="" width={40} height={40} />}
  </span></div>
}

function AnnouncementBody({ kind, title, text, publicationId }: CardNotice) {
  const path = '/api/announcements/' + publicationId
  const story = useQuery({ queryKey: [path], enabled: !!publicationId, queryFn: () => api<Publication>(path), staleTime: Infinity })
  if (publicationId) return <>
    <DialogTitle className="sr-only">{title}</DialogTitle>
    <DialogDescription className="sr-only">{text}</DialogDescription>
    {story.data ? <PublicationBody content={story.data} title={title} update={kind === 'update'} /> :
      story.isError ? <button className="notice-secondary" onClick={() => story.refetch()}>Не удалось загрузить. Повторить</button> :
      <div className="skeleton h-32" aria-label="Загрузка публикации" />}
  </>
  const update = kind === 'update'
  return <>
    <NoticeCover>{update ? <BellRing /> : <Megaphone />}</NoticeCover>
    <small>{update ? 'Обновление ХАБа' : 'От команды ХАБа'}</small>
    <DialogTitle>{title}</DialogTitle>
    <DialogDescription>{text}</DialogDescription>
  </>
}

type Navigate = (path: string, target?: string) => void
function PaymentBody({ item, go }: { item: CardNotice; go: Navigate }) {
  const { teams } = useHub()
  const status = item.paymentStatus!
  const Icon = paymentIcons[status]
  const team = teams.find(t => t.id === item.teamId)
  const subscription = status === 'accepted' && team?.subscriptions.find(s =>
    s.productId === item.product && s.status === 'active')
  const payment = () => go(item.href || '/payments', item.paymentId && 'payment-' + item.paymentId)
  return <>
    <NoticeCover>
      <ProductLogo id={item.product} fallback={<ReceiptText />} />
      <i><Icon /></i>
    </NoticeCover>
    <small>{subscription ? item.title : item.admin ? 'CRM · Платежи' : 'Платежи'}</small>
    <DialogTitle>{subscription ? 'Подписка активна' : item.title}</DialogTitle>
    <DialogDescription>{item.text}</DialogDescription>
    {status === 'rejected' && item.rejectionReason && <p className="notice-reason">
      <strong>Причина отказа</strong>{item.rejectionReason}
    </p>}
    {subscription && team ? <>
      <button className="accent-button" onClick={() => go('/teams/' + team.id, 'subscription-' + item.product)}>Открыть подписку</button>
      <button className="notice-secondary" onClick={payment}>Открыть платёж</button>
    </> : <>
      <button className="accent-button" onClick={payment}>{item.admin ? 'Перейти к проверке' : 'Открыть платёж'}</button>
      {status === 'rejected' && <button className="notice-secondary" onClick={() => go('/support')}>Написать в поддержку</button>}
    </>}
  </>
}

export function NoticeDialog({ item, close, go }: { item?: CardNotice; close: (read: boolean) => void; go: Navigate }) {
  return <Dialog open onOpenChange={open => { if (!open) close(false) }}>
    <DialogContent className="notice-card" data-rich={item?.publicationId ? true : undefined} data-tone={item?.paymentStatus || item?.kind}
      onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}>
      {!item ? <>
        <NoticeCover />
        <DialogTitle>Начало работы</DialogTitle>
        <DialogDescription className="sr-only">Как начать работу в ХАБе</DialogDescription>
        <ol>
          <li>Создай команду</li>
          <li>Выбери подписку в каталоге</li>
          <li>Пригласи волонтёров</li>
        </ol>
        <button className="accent-button" onClick={() => go('/teams', 'team-create')}>Создать команду</button>
        <button className="notice-secondary" onClick={() => go('/teams', 'team-join')}>У меня есть приглашение</button>
      </> : item.paymentStatus ? <PaymentBody item={item} go={go} /> : <>
        <AnnouncementBody {...item} />
        <button className="accent-button" onClick={() => close(true)}>Прочитано</button>
        <button className="notice-secondary" onClick={() => close(false)}>Позже</button>
      </>}
    </DialogContent>
  </Dialog>
}
