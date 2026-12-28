'use client'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ComingSoon } from './coming-soon'
import { TopicIcon } from './topic-icon'
import { stamp, type Chapter } from './timecodes'
import { Check, ChevronDown, ChevronRight, Clock, CirclePlay, Headphones, ImageIcon, ListVideo } from 'lucide-react'
import { count, useAction, useData, useHub } from '@/lib/data'
import { Heading } from './dashboard'
import { LessonMedia } from './flow'
import { EmptyState, ErrorState } from './ui'
import './lessons.css'

export type Lesson = {
  id: string
  title: string
  description: string
  mediaType: 'video' | 'photo' | null
  chapters?: Chapter[]
  duration?: number
  completed?: boolean
  mediaSize?: number
  published: boolean
  updatedAt: string
}
export type Topic = { description?: string; id: string; title: string; lessons: Lesson[] }

export function Lessons({ preview, selected }: { preview?: boolean; selected?: string }) {
  const { me } = useHub()
  const path = '/api/tutorials'
  const catalog = useData<Topic[]>(path, 30000)
  const router = useRouter()
  const progress = useAction()
  const [speed, setSpeed] = useState(1)
  const adminPreview = preview && me.permissions.includes('tutorials.view')
  const program = adminPreview ? '/admin/lessons?preview=admin' : '/learning'
  const lessonHref = (id: string) => program + (adminPreview ? '&' : '?') + 'lesson=' + id
  const video = useRef<HTMLVideoElement>(null)
  const [playback, setPlayback] = useState({ id: '', chapter: -1, duration: 0 })
  const player = useRef<HTMLElement>(null)
  const topics = catalog.data ?? []
  const groups = topics.filter(topic => topic.lessons.length)
  const topic = groups.find(group => group.lessons.some(lesson => lesson.id === selected))
  const current = adminPreview ? topic?.lessons.find(lesson => lesson.id === selected) : undefined
  const chapters = current?.mediaType === 'video' ? current.chapters ?? [] : []
  const ready = current && playback.id === current.id + current.updatedAt
  const editing = preview && me.permissions.includes('tutorials.edit') && current
  const back = editing ? '/admin/lessons?edit=' + current.id : '/admin/lessons'
  function revealPlayer() {
    const element = player.current
    if (element && element.getBoundingClientRect().top < 70) element.scrollIntoView({ block: 'start' })
  }
  function complete(completed: boolean) {
    if (current && !progress.isPending && !!current.completed !== completed)
      progress.mutate({ path: '/api/tutorials/progress', body: { id: current.id, completed } })
  }
  function choose(id: string) {
    router.replace(lessonHref(id), { scroll: false })
    revealPlayer()
  }
  return <main className="page lessons lesson-view">
    {!adminPreview && <ComingSoon section="learning" />}
    <Heading back={adminPreview ?
      [back, editing ? 'К редактированию урока' : 'К урокам'] : current ? [program, 'К программе'] : undefined} title="Обучение"   tools={false} />
    {catalog.isLoading ? <div className="skeleton aspect-video" role="status" aria-label="Загружаем уроки" />
      : !catalog.data ? <ErrorState retry={catalog.refetch} message={catalog.error?.message} />
      : !groups.length ? <EmptyState art="learning" title="Уроков пока нет" description="Здесь появятся записи по работе с программами для медиаслужения." />
      : !current || !topic ? <Program groups={groups} href={lessonHref} />
      : <div className="lesson-grid">
        <article ref={player} className="lesson-player">
          <div className="lesson-screen">
            <LessonMedia key={current.id + current.updatedAt}
              videoRef={video} onEnded={() => complete(true)}
              onReady={media => {
                let rate = speed
                try { rate = Number(localStorage.getItem('hub-lesson-speed')) || rate } catch {}
                if (rate >= 0.25 && rate <= 4) media.playbackRate = rate
              }}
              onRate={rate => {
                setSpeed(rate)
                try { localStorage.setItem('hub-lesson-speed', String(rate)) } catch {}
              }}
              onTime={media => {
                if (!chapters.length) return
                const chapter = chapters.findLastIndex(c => c.seconds <= media.currentTime)
                if (!ready || chapter !== playback.chapter || media.duration !== playback.duration)
                  setPlayback({ id: current.id + current.updatedAt, chapter, duration: media.duration })
              }}
              path={path + '/' + current.id + '/media'} photo={current.mediaType === 'photo'} title={current.title} />
          </div>
          <div className="play-tools">
            {current.mediaType === 'video' && <div role="group" aria-label="Скорость воспроизведения">
              {[0.75, 1, 1.25, 1.5, 1.75, 2].map(rate => <button key={rate}
                aria-pressed={speed === rate} onClick={() => {
                  if (video.current) video.current.playbackRate = rate
                }}>{rate}×</button>)}
            </div>}
            <button disabled={progress.isPending} aria-pressed={!!current.completed}
              onClick={() => complete(!current.completed)}>
              <Check size={16} />{current.completed ? 'Пройдено' : 'Отметить пройденным'}
            </button>
          </div>
          <div className="lesson-info">
            <small>{topic.title}</small>
            <h2>{current.title}</h2>
            {current.description && <p>{current.description}</p>}
          </div>
        </article>
        <aside className="lesson-side">
        {!!chapters.length && <section className="lesson-list card chapter-list">
          <h2><Clock size={18} />Таймкоды</h2>
          {chapters.map((chapter, i) => <button key={chapter.seconds}
            disabled={!ready || chapter.seconds >= playback.duration}
            aria-current={ready && i === playback.chapter ? 'time' : undefined}
            onClick={() => {
              if (!video.current) return
              video.current.currentTime = chapter.seconds
              void video.current.play().catch(() => {})
              revealPlayer()
            }}>
            <time>{stamp(chapter.seconds)}</time><span>{chapter.title}</span>
          </button>)}
        </section>}
        <section className="lesson-list card" aria-label="Уроки по темам">
          <h2><ListVideo size={20} /><Link href={program}>Программа курса</Link></h2>
          {groups.map(group => <section key={group.id}>
            <h3 className="hub-section-title">{group.title}</h3>
            {group.lessons.map(lesson => <button key={lesson.id} aria-current={current.id === lesson.id}
              onClick={() => choose(lesson.id)}>
              {lesson.mediaType === 'photo' ? <ImageIcon size={18} /> : <CirclePlay size={18} />}
              <span>{lesson.title}</span>
            </button>)}
          </section>)}
        </section>
        </aside>
      </div>}
    <section className="lesson-consult card">
      <Headphones size={24} />
      <div><h2>Индивидуальная консультация</h2>
        <p>Обсуди с командой ХАБа, как организовать медиаслужение в твоей церкви.</p></div>
      <Link href="/support?consultation=1" className="accent-button">Записаться через поддержку</Link>
    </section>
    {me.permissions.includes('tutorials.view') &&
      <Link href={back} className="textlink lesson-manage">Управление уроками</Link>}
  </main>
}

function Program({ groups, href }: { groups: Topic[]; href: (id: string) => string }) {
  const lessons = groups.flatMap(group => group.lessons)
  const done = lessons.filter(item => item.completed).length
  const percent = Math.round(done * 100 / lessons.length)
  return <section className="learn-outline" aria-label="Программа курса">
    <header>
      <p>{count(groups.length, ['тема', 'темы', 'тем'])} · {count(lessons.length, ['урок', 'урока', 'уроков'])} · Пройдено {done}</p>
      <div><strong>Прогресс <span>{percent}%</span></strong>
        <progress value={done} max={lessons.length} aria-label="Прогресс курса" /></div>
    </header>
    {groups.map(group => {
      const completed = group.lessons.filter(item => item.completed).length
      const total = group.lessons.length
      return <details key={group.id} open className="card">
        <summary>
          {completed === total ? <span className="topic-icon finished"><Check /></span> : <TopicIcon title={group.title} />}
          <span className="outline-label"><b>{group.title}</b>{group.description && <small>{group.description}</small>}</span>
          <progress value={completed} max={total} aria-label={group.title} />
          <span>{completed}/{total}</span><ChevronDown size={17} />
        </summary>
        {group.lessons.map(item => <Link key={item.id} href={href(item.id)}>
          {item.completed ? <span className="finished" aria-label="Пройдено"><Check size={17} /></span>
            : item.mediaType === 'photo' ? <ImageIcon /> : <CirclePlay />}
          <span className="outline-label">{item.title}
            <small>{item.duration ? <><Clock size={14} />{stamp(Math.round(item.duration))}</>
              : item.mediaType === 'photo' ? 'Изображение' : 'Видео'}
              {!!item.chapters?.length && ' · ' + count(item.chapters.length, ['глава', 'главы', 'глав'])}
            </small>
          </span>
          <ChevronRight size={17} />
        </Link>)}
      </details>
    })}
  </section>
}
