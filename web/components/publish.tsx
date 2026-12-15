'use client'
import { useState } from 'react'
import { Megaphone, ArrowLeft } from 'lucide-react'
import { useAction } from '@/lib/data'
import { Dialog, DialogContent, DialogTitle, DialogTrigger, DialogDescription } from './ui/dialog'
import { Input } from './ui/input'
import { Textarea } from './ui/textarea'
import { useToast } from './toast'
export function Publish({ disabled = false }: { disabled?: boolean }) {
  const [open, set] = useState(false),
    [preview, show] = useState(false),
    [title, name] = useState(''),
    [text, write] = useState('')
  const toast = useToast()
  const send = useAction(() => {
    set(false)
    show(false)
    name('')
    write('')
    toast('Обновление опубликовано в ХАБ')
  })
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!send.isPending) {
          set(v)
          show(false)
        }
      }}
    >
      <DialogTrigger className="secondary-button" disabled={disabled}>
        <Megaphone size={18} />
        Обновление
      </DialogTrigger>
      <DialogContent className="publish">
        {preview && (
          <button className="flow-back" disabled={send.isPending} onClick={() => show(false)}>
            <ArrowLeft size={16} />
            Назад
          </button>
        )}
        <DialogTitle>
          <span className="notice-icon">
            <Megaphone />
          </span>
          {preview ? 'Предпросмотр' : 'Обновление ХАБ'}
        </DialogTitle>
        <DialogDescription>
          Уведомление увидят все пользователи веб-кабинета. Сообщения в Telegram не отправляются.
        </DialogDescription>
        {preview ? (
          <>
            <div className="card panel announcement">
              <strong>{title}</strong>
              <p className="whitespace-pre-wrap">{text}</p>
            </div>
            <div className="actions">
              <button
                className="accent-button"
                disabled={send.isPending}
                onClick={() => send.mutate({ path: '/api/admin/announcements', body: { title, text } })}
              >
                Опубликовать для всех
              </button>
            </div>
          </>
        ) : (
          <>
            <Input
              maxLength={90}
              aria-label="Заголовок"
              placeholder="Заголовок"
              value={title}
              onChange={(e) => name(e.target.value)}
            />
            <Textarea
              aria-label="Текст обновления"
              placeholder="Что изменилось?"
              maxLength={1500}
              value={text}
              onChange={(e) => write(e.target.value)}
            />
            <button
              className="accent-button"
              disabled={!title.trim() || !text.trim()}
              onClick={() => show(true)}
            >
              Предпросмотр
            </button>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
