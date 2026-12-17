'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { Check, SquarePen, Trash2, X } from 'lucide-react'
import { post, useAction } from '@/lib/data'
import { useToast } from './toast'
import { Button } from './ui/button'
import { TeamMark } from './team-mark'
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogTitle, AlertDialogTrigger,
} from './ui/alert-dialog'

type TeamInfo = { id: string; name: string }

export function DeleteTeam({ id, name, admin = false, disabled }: TeamInfo & { admin?: boolean; disabled?: boolean }) {
  const router = useRouter()
  const client = useQueryClient()
  const toast = useToast()
  const [dialog, setDialog] = useState<{ token: string; warning: string; final: boolean }>()
  const [busy, setBusy] = useState(false)
  const [seconds, setSeconds] = useState(5)
  const [error, setError] = useState('')
  const path = '/api/teams/' + id + '/delete'
  useEffect(() => {
    if (!dialog || dialog.final) return
    const end = Date.now() + 5000
    const timer = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setSeconds(remaining)
      if (!remaining) clearInterval(timer)
    }, 100)
    return () => clearInterval(timer)
  }, [dialog])

  async function proceed() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      if (!dialog) {
        const first = await post<{ token: string; warning: string }>(path, { admin, step: 'start' })
        setSeconds(5)
        setDialog({ ...first, final: false })
      } else if (!dialog.final) {
        const next = await post<{ token: string }>(path, { admin, step: 'confirm', token: dialog.token })
        setDialog({ ...dialog, token: next.token, final: true })
      } else {
        await post(path, { admin, step: 'delete', token: dialog.token })
        setDialog(undefined)
        client.removeQueries({ type: 'inactive', predicate: q => String(q.queryKey[0]).startsWith('/api/admin/directory?') })
        router.replace(admin ? '/admin/teams' : '/teams')
        void client.invalidateQueries({ predicate: q => {
          const key = String(q.queryKey[0])
          return key.startsWith('/api/') && !key.startsWith('/api/teams/' + id + '/')
        } })
        toast('Команда удалена')
      }
    } catch (e) {
      if (dialog) setError((e as Error).message)
      else toast((e as Error).message)
    } finally { setBusy(false) }
  }
  return <AlertDialog open={!!dialog} onOpenChange={open => {
    if (busy) return
    if (open) void proceed()
    else if (dialog) {
      setDialog(undefined)
      void post(path, { admin, step: 'cancel', token: dialog.token }).catch(() => {})
    }
  }}>
    <AlertDialogTrigger asChild>
      {admin ? (
        <button className="card-tool tool-delete" disabled={disabled || busy}
          title="Удалить команду" aria-label="Удалить команду">
          <Trash2 />
        </button>
      ) : (
        <Button className="secondary-button decline mt-5" disabled={busy}>
          <Trash2 /> Удалить команду
        </Button>
      )}
    </AlertDialogTrigger>
    {dialog && <AlertDialogContent className="hub-confirm delete-account">
      <AlertDialogTitle>{dialog.final ? 'Точно удалить навсегда?' : 'Удалить команду?'}</AlertDialogTitle>
      <div className="person-selected"><TeamMark name={name} /><strong className="min-w-0 wrap-anywhere">{name}</strong></div>
      <AlertDialogDescription>{dialog.final
        ? 'Это последнее подтверждение. Команда и все её подписки будут удалены без возврата средств.'
        : dialog.warning}</AlertDialogDescription>
      {error && <p role="alert" className="text-red-300">{error}</p>}
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>Отмена</AlertDialogCancel>
        <button key={String(dialog.final)} className="delete-user-action disabled:opacity-50" disabled={busy || seconds > 0}
          onClick={proceed}><Trash2 size={16}/>{dialog.final ? 'Удалить навсегда' : 'Удалить команду' + (seconds ? ' · ' + seconds + ' с' : '')}</button>
      </AlertDialogFooter>
    </AlertDialogContent>}
  </AlertDialog>
}

export function TeamTitle({ id, name }: TeamInfo) {
  const [draft, setDraft] = useState<string | null>(null)
  const toast = useToast()
  const rename = useAction(() => { setDraft(null); toast('Название изменено') })
  if (draft !== null) return (
    <form className="team-title" onSubmit={event => {
      event.preventDefault()
      if (rename.isPending) return
      const next = draft.trim()
      if (next === name) return setDraft(null)
      rename.mutate({ path: '/api/teams/' + id + '/rename', body: { name: next } })
    }} onKeyDown={event => {
      if (event.key === 'Escape' && !rename.isPending) setDraft(null)
    }}>
      <h1 className="team-title-editor">
        <span aria-hidden="true">{draft || '\u00a0'}</span>
        <textarea autoFocus required rows={1} aria-label="Название команды" name="name"
          minLength={3} maxLength={50} value={draft} disabled={rename.isPending}
          onChange={event => setDraft(event.target.value.replace(/\n/g, ' '))}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }} />
      </h1>
      <button className="card-tool save" title="Сохранить" aria-label="Сохранить" disabled={rename.isPending || draft.trim().length < 3}>
        <Check />
      </button>
      <button type="button" className="card-tool" title="Отменить" aria-label="Отменить"
        disabled={rename.isPending} onClick={() => setDraft(null)}>
        <X />
      </button>
    </form>
  )
  return (
    <div className="team-title">
      <h1>{name}</h1>
      <button className="card-tool" title="Изменить название команды" aria-label="Изменить название команды"
        onClick={() => setDraft(name)}>
        <SquarePen />
      </button>
    </div>
  )
}
