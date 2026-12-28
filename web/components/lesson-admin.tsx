'use client'
import Link from 'next/link'
import { useState } from 'react'
import { TopicIcon } from './topic-icon'
import { LessonOrder } from './lesson-order'
import { ChevronDown, Pencil, Plus, Video, FileText, Clock, Eye } from 'lucide-react'
import { count, useAction, useData, useHub } from '@/lib/data'
import { Heading } from './dashboard'
import { EmptyState, ErrorState } from './ui'
import { LessonMedia } from './flow'
import { DeleteMaterial, LessonUpload } from './lesson-upload'
import type { Topic, Lesson } from './lessons'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Input } from './ui/input'
import { Textarea } from './ui/textarea'
import './lessons.css'

const path = '/api/admin/tutorials/change'

function Editor({ item }: { item?: Topic }) {
  const [open, toggle] = useState(false)
  const save = useAction(() => toggle(false))
  const kind = 'topic'
  const label = !item ? 'Добавить тему' : 'Изменить тему'
  return <Dialog open={open} onOpenChange={value => {
    if (!save.isPending) { save.reset(); toggle(value) }
  }}>
    <DialogTrigger className={item ? 'lesson-icon' : 'secondary-button'} aria-label={item ? label + ' «' + item.title + '»' : label}>
      {item ? <Pencil size={17} /> : <><Plus size={18} />{label}</>}
    </DialogTrigger>
    <DialogContent className="lesson-dialog" aria-describedby={undefined}>
      <DialogTitle>{label}</DialogTitle>
      <form className="lesson-form" onSubmit={event => {
        event.preventDefault()
        const fields = Object.fromEntries(new FormData(event.currentTarget))
        save.mutate({ path, body: { ...fields, kind, id: item?.id, action: item ? 'edit' : 'create' } })
      }}>
        {item && <div className="flex items-center gap-3"><TopicIcon title={item.title} />
          <strong>{count(item.lessons.length, ['урок', 'урока', 'уроков'])}</strong></div>}
        <label>Название<Input required pattern=".*\S.*" maxLength={80} name="title" defaultValue={item?.title} /></label>
        <label>Описание<Textarea maxLength={850} name="description" rows={4} defaultValue={item?.description} /></label>
        {save.error && <p role="alert">{save.error.message}</p>}
        <button className="accent-button" disabled={save.isPending}>{save.isPending ? 'Сохраняем…' : 'Сохранить'}</button>
        {item && <DeleteMaterial item={item} close={() => toggle(false)} disabled={save.isPending} />}
      </form>
    </DialogContent>
  </Dialog>
}

function LessonPreview({ lesson }: { lesson: Lesson }) {
  const words = lesson.description?.trim().split(/\s+/).filter(Boolean).length
  const size = lesson.mediaSize && (lesson.mediaSize / 1048576).toLocaleString('ru', { maximumFractionDigits: 2 })
  return <Dialog>
    <DialogTrigger className="course-preview">
      <strong>{lesson.title}</strong>
      <span className="course-meta">
        <small data-media={!!lesson.mediaType}><Video size={14} />
          {lesson.mediaType === 'photo' ? 'Фото' : lesson.mediaType ? (size ? size + ' МБ' : 'Видео') : 'Без видео'}
        </small>
        {!!words && <small><FileText size={13} />{count(words, ['слово', 'слова', 'слов'])}</small>}
        {!!lesson.chapters?.length && <small><Clock size={13} />{count(lesson.chapters.length, ['глава', 'главы', 'глав'])}</small>}
        {!lesson.published && <small>Черновик</small>}
      </span>
    </DialogTrigger>
    <DialogContent className="lesson-dialog" aria-describedby={undefined}>
      <DialogTitle>{lesson.title}</DialogTitle>
      {lesson.mediaType && <LessonMedia path={'/api/admin/tutorials/' + lesson.id + '/media'}
        photo={lesson.mediaType === 'photo'} title={lesson.title} />}
      <p className="whitespace-pre-line">{lesson.description}</p>
    </DialogContent>
  </Dialog>
}

export function LessonAdmin({ initialEdit }: { initialEdit?: string }) {
  const { me } = useHub()
  const edit = me.permissions.includes('tutorials.edit')
  const catalog = useData<Topic[]>('/api/admin/tutorials', 30000)
  const change = useAction()
  const [closed, collapse] = useState<string[]>([])
  const topics = catalog.data ?? []
  return <main className="page lessons studio">
    <Heading title="Уроки" tools={false} />
    <div className="lesson-tools">
      {edit && topics.length > 0 && <LessonUpload main topics={topics} topicId={topics[0].id} />}
      {edit && <Editor />}
      <Link href="/admin/lessons?preview=admin" className="textlink"><Eye size={16}/>Как видят ученики</Link>
    </div>
    {catalog.isLoading ? <div className="skeleton h-64" />
      : !catalog.data ? <ErrorState retry={catalog.refetch} message={catalog.error?.message} />
      : !topics.length ? <EmptyState art="learning" title="Тем пока нет" /> : <LessonOrder items={topics} editable={edit}>
      {(topic, topicGrip) =>
      <section className="course-block card" key={topic.id}>
        <header className="course-row">
          {topicGrip}
          <button className="course-title" aria-expanded={!closed.includes(topic.id)} disabled={!topic.lessons.length}
            onClick={() => collapse(closed.includes(topic.id) ? closed.filter(id => id !== topic.id) : [...closed, topic.id])}>
            <TopicIcon title={topic.title} />
            <span><strong>{topic.title}</strong>{topic.description && <small>{topic.description}</small>}</span>
            <b>{topic.lessons.length}</b>
            {!!topic.lessons.length && <ChevronDown size={16} />}
          </button>
          {edit && <><LessonUpload topics={topics} topicId={topic.id} /><Editor item={topic} /></>}
        </header>
        {!closed.includes(topic.id) && <LessonOrder items={topic.lessons} topicId={topic.id} editable={edit}>
          {(lesson, lessonGrip) => <div className="course-row">
          {lessonGrip}
          <LessonPreview lesson={lesson} />
          {edit && <>
            <button role="switch" className="lesson-switch" aria-checked={lesson.published}
              aria-label={'Публикация «' + lesson.title + '»'} title={lesson.published ? 'Снять с публикации' : 'Опубликовать'}
              disabled={change.isPending || (!lesson.mediaType && !lesson.published)}
              onClick={() => change.mutate({ path, body: { kind: 'lesson', id: lesson.id, action: 'publish', published: !lesson.published } })} />
            <LessonUpload topics={topics} topicId={topic.id} lesson={lesson} initialOpen={initialEdit === lesson.id} />
          </>}
        </div>}
        </LessonOrder>}
      </section>}
      </LessonOrder>}
  </main>
}
