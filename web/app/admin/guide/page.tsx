'use client'
import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Monitor, Plus, Smartphone, Trash2, X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { ErrorState, PageSkeleton } from '@/components/ui'
import { MessageEditor } from '@/components/message-editor'
import { useToast } from '@/components/toast'
import { useAction } from '@/lib/data'
import { Directory } from '../../guide/directory'
import { useArticle } from '../../guide/use-article'
import type { Article, Section } from '../../guide/articles'
import { GuideBody } from '../../guide/guide-body'
import './editor.css'

function Editor({ initial: source, close }: { initial: Article; close: () => void }) {
  const [initial] = useState(source)
  const [draft, setDraft] = useState(initial)
  const [index, select] = useState(0)
  const [mobile, phone] = useState(false)
  const [loading, load] = useState(false)
  const [confirm, ask] = useState<'discard' | 'remove'>()
  const toast = useToast()
  const save = useAction(() => {
    close()
    toast('Инструкция опубликована', 'accepted')
  })
  const busy = loading || save.isPending
  const current = draft.sections[index]
  function update(patch: Partial<Section>) {
    setDraft(old => ({ ...old, sections: old.sections.map((s, i) => i === index ? { ...s, ...patch } : s) }))
  }
  function move(to: number) {
    const sections = [...draft.sections]
    sections.splice(to, 0, ...sections.splice(index, 1))
    setDraft({ ...draft, sections })
    select(to)
  }
  function leave() {
    if (busy) return
    if (draft === initial) close()
    else ask('discard')
  }
  function publish() {
    if (!draft.title.trim() || !draft.description.trim()) return toast('Добавь название и описание статьи')
    const missing = draft.sections.findIndex(s => !s.title.trim() || !s.message.length)
    if (missing !== -1) {
      select(missing)
      return toast('Добавь название и текст раздела ' + (missing + 1))
    }
    const body = { ...draft, version: draft.version ?? 0 }
    if (new Blob([JSON.stringify(body)]).size > 4_000_000) return toast('Статья больше 4 МБ. Уменьши размер изображений.')
    save.mutate({ path: '/api/admin/guides/' + draft.slug, body })
  }
  return <DialogContent className="letter-editor guide-editor" showCloseButton={false} aria-describedby={undefined}
    onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}
    onPointerDownOutside={e => { e.preventDefault(); leave() }}
    onEscapeKeyDown={e => { e.preventDefault(); if (!document.querySelector('.letter-context')) leave() }}>
    <div className="letter-head">
      <DialogTitle>{initial.title ? 'Редактировать инструкцию' : 'Новая инструкция'}</DialogTitle>
      <button className="accent-button" disabled={busy || draft === initial} onClick={publish}>
        <Check size={17} />{save.isPending ? 'Сохраняем…' : 'Опубликовать'}
      </button>
      <button aria-label="Закрыть редактор" onClick={leave}><X size={20} /></button>
    </div>
    <div className="letter-work">
      <div className="letter-stage">
        <div className="between">
          <span>Как увидит пользователь</span>
          <div className="letter-toggle">
            <button aria-label="Компьютер" aria-pressed={!mobile} onClick={() => phone(false)}><Monitor size={17} /></button>
            <button aria-label="Телефон" aria-pressed={mobile} onClick={() => phone(true)}><Smartphone size={17} /></button>
          </div>
        </div>
        <div className="guide-preview" data-mobile={mobile} key={index}>
          <h2>{draft.title || 'Название инструкции'}</h2>
          <p className="muted">{draft.description}</p>
          <h3>{current.title || 'Название раздела'}</h3>
          <GuideBody section={current} />
        </div>
      </div>
      <div className="letter-fields">
        <div className="letter-block">
          <label>Название инструкции<input maxLength={100} disabled={busy} value={draft.title}
            onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
          <label>Описание в списке<input maxLength={180} disabled={busy} value={draft.description}
            onChange={e => setDraft({ ...draft, description: e.target.value })} /></label>
        </div>
        <div className="letter-block">
          <div className="letter-label">Разделы
            <div>
              <button disabled={busy || !index} aria-label="Поднять раздел" onClick={() => move(index - 1)}><ArrowUp size={17} /></button>
              <button disabled={busy || index === draft.sections.length - 1} aria-label="Опустить раздел" onClick={() => move(index + 1)}><ArrowDown size={17} /></button>
              <button disabled={busy || draft.sections.length === 1} aria-label="Удалить раздел" onClick={() => ask('remove')}><Trash2 size={17} /></button>
            </div>
          </div>
          <div className="guide-tabs">
            {draft.sections.map((s, i) => <button key={i} disabled={busy} aria-pressed={index === i}
              onClick={() => select(i)}>{i+1}. {s.title || 'Без названия'}</button>)}
            <button disabled={busy || draft.sections.length >= 30} onClick={() => {
              setDraft({ ...draft, sections: [...draft.sections, { title: '', message: [] }] })
              select(draft.sections.length)
            }}><Plus size={15} />Раздел</button>
          </div>
          <label>Название раздела<input maxLength={140} disabled={busy} value={current.title} onChange={e => update({ title: e.target.value })} /></label>
          <MessageEditor key={index + '-' + draft.sections.length} initial={current.message} change={message => update({ message })} busy={busy} loading={load} />
          <small className="muted">Поставь курсор между шагами и нажми «Фото». Чтобы заменить снимок или удалить его, нажми на него в редакторе.</small>
        </div>
      </div>
    </div>
    <Dialog open={!!confirm} onOpenChange={v => { if (!v) ask(undefined) }}>
      <DialogContent className="letter-mini" aria-describedby={undefined}>
        <DialogTitle>{confirm === 'discard' ? 'Закрыть без сохранения?' : 'Удалить раздел?'}</DialogTitle>
        <button className="accent-button" onClick={() => ask(undefined)}>Продолжить редактирование</button>
        <button className="secondary-button" onClick={() => {
          if (confirm === 'discard') return close()
          setDraft({ ...draft, sections: draft.sections.filter((_, i) => i !== index) })
          select(Math.max(0, index - 1))
          ask(undefined)
        }}>{confirm === 'discard' ? 'Закрыть без сохранения' : 'Удалить раздел'}</button>
      </DialogContent>
    </Dialog>
  </DialogContent>
}

function LoadEditor({ slug, close }: { slug: string; close: () => void }) {
  const { query, article } = useArticle(slug)
  const [blank] = useState<Article>(() => ({
    slug: crypto.randomUUID(), title: '', description: '', sections: [{ title: '', message: [] }],
  }))
  if (slug && (query.isLoading || !article || query.isError))
    return <DialogContent className="letter-mini" aria-describedby={undefined}>
      <DialogTitle>Инструкция</DialogTitle>
      {query.isLoading ? <PageSkeleton rows /> : <ErrorState retry={query.refetch} message="Не удалось загрузить статью" />}
    </DialogContent>
  return <Editor initial={article ?? blank} close={close} />
}

export default function GuideAdmin() {
  const [slug, edit] = useState<string>()
  const close = () => edit(undefined)
  return <>
    <Directory edit={edit} />
    <Dialog open={slug !== undefined} onOpenChange={value => { if (!value) close() }}>
      {slug !== undefined && <LoadEditor slug={slug} close={close} />}
    </Dialog>
  </>
}
