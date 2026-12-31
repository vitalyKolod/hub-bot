import { useState } from 'react'
import { Ban, Info, RotateCcw, X } from 'lucide-react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { post } from '@/lib/data'
import type { Subscription, Team } from '@/lib/types'
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogTitle, AlertDialogTrigger } from './ui/alert-dialog'

export function RenewalDecision({ team, sub }: { team: Team; sub: Subscription }) {
  const [open, setOpen] = useState(false)
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (decline: boolean) => post('/api/teams/' + team.id + '/renewal', {
      product: sub.productId, decline, expiresAt: sub.expiresAt,
    }),
    onSuccess: () => {
      setOpen(false)
      return client.invalidateQueries({ queryKey: ['/api/teams'] })
    },
  })
  const declined = save.isPending ? !save.variables : sub.renewalDeclined
  const label = declined ? 'Вернуть продление' : 'Отменить продление'
  const Icon = declined ? RotateCcw : Ban
  if (team.viewerRole !== 'owner' || sub.status !== 'active' || !sub.expiresAt || sub.renewalPending) return null
  const until = new Date(sub.expiresAt).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  return <AlertDialog open={open} onOpenChange={value => {
    if (!save.isPending) {
      save.reset()
      setOpen(value)
    }
  }}>
    <AlertDialogTrigger disabled={save.isPending} className={declined ? 'secondary-button' : 'renewal-stop'} title={label} aria-label={label}>
      <Icon size={20} />{declined && label}
    </AlertDialogTrigger>
    <AlertDialogContent className="hub-confirm renewal-confirm">
      <AlertDialogTitle>
        <span className={declined ? 'notice-icon' : 'renewal-stop'}><Icon size={22} /></span>
        {declined ? 'Вернуть продление' : 'Отмена подписки'}
      </AlertDialogTitle>
      <AlertDialogCancel className="renewal-close" aria-label="Закрыть" disabled={save.isPending}><X /></AlertDialogCancel>
      <AlertDialogDescription asChild>
        <div className="renewal-question">
          <strong>{label} «{sub.productId === 'propresenter' ? 'ProPresenter' : sub.productName}» для команды «{team.name}»?</strong>
          <p>Доступ сохранится до {until}</p>
          <div><Info size={19} /><span>{declined
            ? 'Напоминания снова включатся. Оплатить следующий период нужно будет вручную.'
            : 'Напоминания о продлении отключатся. До конца срока ты сможешь изменить решение.'}
            {!declined && sub.productId === 'propresenter' && ' В открытом сборе отказ коснётся всех неоплаченных устройств этого периода.'}
          </span></div>
        </div>
      </AlertDialogDescription>
      {save.isError && <p role="alert">{save.error.message}</p>}
      <div className="renewal-buttons">
        <button className="secondary-button" disabled={save.isPending} onClick={() => save.mutate(!declined)}>{save.isPending ? 'Сохраняем…' : 'Подтвердить'}</button>
        <AlertDialogCancel className="renewal-stop" disabled={save.isPending}>Отмена действия</AlertDialogCancel>
      </div>
    </AlertDialogContent>
  </AlertDialog>
}
