'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronRight, Send, MessageCircle } from 'lucide-react'
import { useHub, useAction, useData, post, date } from '@/lib/data'
import type { Conversation } from '@/lib/types'
import { Heading } from './dashboard'
import { EmptyState, ErrorState, PageSkeleton } from './ui'
import { FileButton, encodeFile } from './flow'
type Topics = { categories: Record<string, string>; issues: Record<string, Record<string, string>> }
const base = (admin: boolean) => (admin ? '/api/admin/support' : '/api/support/conversations')
const route = (admin: boolean) => (admin ? '/admin/support' : '/support')
function topic(t: Conversation, data?: Topics) {
  return data?.issues[t.category || '']?.[t.subcategory || ''] || 'Обращение'
}
export function Tickets({ admin = false }: { admin?: boolean }) {
  const tickets = useData<Conversation[]>(base(admin)),
    topics = useData<Topics>('/api/support/topics', 600000)
  const [category, choose] = useState(''),
    router = useRouter()
  const create = useAction<Conversation>((t) => router.push('/support/' + t.id))
  if (tickets.isLoading) return <PageSkeleton />
  if (!tickets.data) return <ErrorState message={tickets.error?.message} retry={tickets.refetch} />
  const open = tickets.data.find((t) => t.status === 'open')
  return (
    <div className={admin ? 'stack' : 'dashboard'}>
      <section className="card panel">
        <h2>
          <MessageCircle />
          Обращения
        </h2>
        {!tickets.data.length ? (
          <p className="muted mt-4">Здесь будет история переписки с поддержкой.</p>
        ) : (
          <div className="rows">
            {tickets.data.map((t) => (
              <Link className="row" key={t.id} href={route(admin) + '/' + t.id}>
                <div className="grow">
                  <strong>{topic(t, topics.data)}</strong>
                  <small>
                    {admin ? 'ID ' + t.userId + ' · ' : ''}
                    {date(t.updatedAt)}
                  </small>
                </div>
                <span className={'badge ' + (t.status === 'open' ? 'active' : 'pending')}>
                  {t.status === 'open' ? 'Открыто' : 'Закрыто'}
                </span>
                <ChevronRight size={17} />
              </Link>
            ))}
          </div>
        )}
      </section>
      {!admin && (
        <div className="stack">
          <div className="card panel stack">
            {open ? (
              <Link className="accent-button" href={'/support/' + open.id}>
                Продолжить диалог
              </Link>
            ) : topics.data ? (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  create.mutate({
                    path: base(false),
                    body: Object.fromEntries(new FormData(e.currentTarget)),
                  })
                }}
              >
                <h2>Новое обращение</h2>
                <label className="field">
                  <span>Тема</span>
                  <select name="category" required onChange={(e) => choose(e.target.value)}>
                    <option value="">Выбери тему</option>
                    {Object.entries(topics.data.categories).map(([v, title]) => (
                      <option value={v} key={v}>
                        {title}
                      </option>
                    ))}
                  </select>
                </label>
                {category && (
                  <label className="field">
                    <span>Вопрос</span>
                    <select name="subcategory" key={category} required>
                      {Object.entries(topics.data.issues[category]).map(([v, title]) => (
                        <option value={v} key={v}>
                          {title}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button disabled={!category || create.isPending} className="accent-button">
                  Открыть диалог
                </button>
              </form>
            ) : topics.error ? (
              <ErrorState retry={topics.refetch} />
            ) : (
              <div className="skeleton h-32" />
            )}
            <Link className="secondary-button" href="/guide">
              Инструкции
            </Link>
            <a className="textlink" href="https://t.me/vitaly_kolodchenko" target="_blank" rel="noreferrer">
              Написать разработчику
            </a>
          </div>
        </div>
      )}
    </div>
  )
}
export function Chat({ id, admin = false }: { id: string; admin?: boolean }) {
  const path = base(admin) + '/' + id
  const { me } = useHub(),
    query = useData<Conversation>(path, 5000),
    change = useAction(),
    client = useQueryClient()
  const form = useRef<HTMLFormElement>(null),
    list = useRef<HTMLDivElement>(null)
  const [file, setFile] = useState<File>()
  const send = useMutation({
    mutationFn: async (text: string) =>
      post(path + '/messages', { text, file: file ? await encodeFile(file) : undefined }),
    onSuccess: () => {
      form.current?.reset()
      setFile(undefined)
      void client.invalidateQueries({ queryKey: [path] })
    },
  })
  const messages = query.data?.messages || []
  useEffect(() => {
    const el = list.current
    if (el) el.scrollTop = el.scrollHeight
  }, [messages.length])
  if (query.isLoading) return <PageSkeleton />
  if (!query.data)
    return (
      <main className="page">
        <ErrorState retry={query.refetch} message={query.error?.message} />
      </main>
    )
  const open = query.data.status === 'open',
    canReply = !admin || me.permissions.includes('support.reply')
  return (
    <main className="page">
      <Heading tools={false} title={admin ? 'Обращение' : 'Поддержка'}>
        <Link className="textlink" href={route(admin)}>
          Все обращения
        </Link>
      </Heading>
      <section className="card panel stack">
        <div className="between">
          <strong>{open ? 'Диалог открыт' : 'Обращение закрыто'}</strong>
          {canReply && (admin || open) && (
            <button
              className="secondary-button"
              disabled={change.isPending}
              onClick={() => {
                if (!open || confirm('Завершить обращение?'))
                  change.mutate({ path: path + (open ? '/close' : '/reopen') })
              }}
            >
              {open ? 'Завершить' : 'Возобновить'}
            </button>
          )}
        </div>
        <div ref={list} className="chat">
          {!messages.length ? (
            <EmptyState
              title="Сообщений пока нет"
              description="Здесь появятся сообщения из HUB и Telegram."
            />
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={'bubble ' + (m.senderType === (admin ? 'admin' : 'user') ? 'mine' : '')}
              >
                <p className="whitespace-pre-wrap">{m.text}</p>
                {m.attachments.map((a, i) => (
                  <FileButton
                    key={i}
                    path={path + '/files/' + m.id + '/' + i}
                    label={a.fileName || 'Скачать вложение'}
                  />
                ))}
                <small>
                  {m.senderType === 'admin'
                    ? 'Поддержка'
                    : m.senderType === 'system'
                      ? 'HUB'
                      : 'Пользователь'}{' '}
                  · {new Date(m.createdAt).toLocaleString('ru-RU')}
                </small>
              </div>
            ))
          )}
        </div>
        {open && canReply && (
          <form
            className="stack"
            ref={form}
            onSubmit={(e) => {
              e.preventDefault()
              send.mutate(String(new FormData(e.currentTarget).get('text') || ''))
            }}
          >
            <textarea
              aria-label="Сообщение"
              name="text"
              maxLength={file ? 1000 : 4000}
              placeholder="Сообщение"
              required={!file}
              disabled={send.isPending}
            />
            <div className="actions justify-between">
              <label className="field">
                <span>Вложение до 8 МБ</span>
                <input type="file" onChange={(e) => setFile(e.target.files?.[0])} disabled={send.isPending} />
              </label>
              <button className="accent-button" disabled={send.isPending}>
                <Send size={17} />
                Отправить
              </button>
            </div>
            {send.error && <p role="alert">{send.error.message}</p>}
          </form>
        )}
      </section>
    </main>
  )
}
