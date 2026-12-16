'use client'
import { NoticeCover } from './notice-card'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { Copy, UserRoundPlus, Clock3 } from 'lucide-react'
import { post, useAction, useHub } from '@/lib/data'
import { useToast } from './toast'
import { FlowButton } from './flow'
import { Confirm } from './controls'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from './ui/dialog'
import { PersonPicker } from './person-picker'
import { Textarea } from './ui/textarea'
import { ErrorState } from './ui'

type Slot = { code: string; recipient?: string; reason?: string }
export type Invitation = { inviteCode: string; teamName: string; inviter: string }

function Seat({ slot, path, active, id }: { id: string; slot: Slot; path: string; active: boolean }) {
  const toast = useToast()
  const change = useAction<{ sent?: boolean }>(result => {
    toast(result.sent ? 'Приглашение в уведомлениях участника' : 'Место снова свободно')
  })
  if (slot.recipient) return <div className="invite-seat">
    <strong><Clock3 size={17} /> Ждём ответа · {slot.recipient}</strong>
    <Confirm title="Отозвать приглашение?" description="Старый код перестанет работать. Место останется за командой."
      run={() => change.mutate({ path, body: { action: 'cancel', code: slot.code } })}>
      <button className="textlink" disabled={change.isPending}>Отозвать</button>
    </Confirm>
  </div>
  return <div className="invite-seat">
    <strong><UserRoundPlus size={18} /> Свободное место</strong>
    {slot.reason && <p>Приглашение отклонено. Причина — {slot.reason}</p>}
    {active && <PersonPicker teamId={id} busy={change.isPending} label="Пригласить в ХАБ"
      onConfirm={target => change.mutate({ path, body: { action: 'send', code: slot.code, target } })} />}
    <div className="between">
      <code>{slot.code}</code>
      <button className="textlink" onClick={async () => {
        try {
          await navigator.clipboard.writeText(slot.code)
          toast('Код скопирован')
        } catch { toast('Выдели код и скопируй вручную') }
      }}><Copy size={15} /> Скопировать код</button>
    </div>
  </div>
}

export function TeamInvitations({ id, active }: { id: string; active: boolean }) {
  const path = '/api/teams/' + id + '/invites'
  const slots = useQuery({ queryKey: [path], queryFn: () => post<Slot[]>(path), refetchInterval: 15000 })
  return <div className="stack mt-5">
    <h2>Добавить участника</h2>
    {slots.isLoading && <div className="skeleton h-20" />}
    {slots.data && <p className="muted">{!slots.data.length
      ? 'Выбери способ оплаты и волонтёра, затем оплати место. После проверки чека волонтёр получит приглашение в кабинете.'
      : slots.data.some(slot => !slot.recipient)
        ? 'Место уже оплачено. Найди человека по имени, @нику или ID либо передай ему код для раздела «Мои команды».'
        : 'Приглашения отправлены. Если человек откажется, его место можно будет использовать снова.'}</p>}
    {slots.error ? <ErrorState retry={slots.refetch} message={slots.error.message} /> :
      slots.data?.map(slot => <Seat id={id} key={slot.code} slot={slot} path={path} active={active} />)}
    {active ? slots.data && !slots.error && <FlowButton label={slots.data.length ? 'Добавить ещё одного волонтёра' : 'Добавить волонтёра'}
      entry="add_volunteer" teamId={id} /> : <p className="muted">Для новых приглашений нужна активная подписка.</p>}
  </div>
}

export function InvitationDialog({ invitation, close }: { invitation: Invitation; close: () => void }) {
  const [declining, decline] = useState(false)
  const [reason, setReason] = useState('')
  const { select } = useHub()
  const router = useRouter()
  const toast = useToast()
  const respond = useAction<{ id?: string }>(result => {
    close()
    if (result.id) {
      select(result.id)
      router.push('/teams/' + result.id)
      toast('Ты в команде!')
    } else toast('Приглашение отклонено')
  })
  return <Dialog open onOpenChange={open => { if (!open) close() }}>
    <DialogContent className="notice-card" onOpenAutoFocus={e => {
      e.preventDefault()
      if (e.currentTarget instanceof HTMLElement) e.currentTarget.focus()
    }}>
      <NoticeCover />
      <small>Приглашение в команду</small>
      <DialogTitle>{invitation.teamName}</DialogTitle>
      <DialogDescription><strong>{invitation.inviter}</strong> приглашает тебя.</DialogDescription>
      {declining && <label className="field">Почему ты отказываешься? Ответ увидит владелец.
        <Textarea maxLength={200} value={reason} onChange={e => setReason(e.target.value)} />
      </label>}
      <button className="accent-button" disabled={respond.isPending || (declining && !reason.trim())}
        onClick={() => respond.mutate({ path: '/api/invite', body: { code: invitation.inviteCode,
          ...(declining ? { decline: true, reason } : { accept: true }) } })}>
        {declining ? 'Отправить отказ' : 'Вступить в команду'}
      </button>
      <button className="notice-secondary" disabled={respond.isPending} onClick={() => decline(!declining)}>
        {declining ? 'Назад' : 'Отклонить'}
      </button>
    </DialogContent>
  </Dialog>
}
