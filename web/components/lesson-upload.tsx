import { useEffect, useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, UploadCloud } from 'lucide-react'
import { api } from '@/lib/api'
import { post, useAction } from '@/lib/data'
import { LessonMedia } from './flow'
import { Choice, Confirm } from './controls'
import { useToast } from './toast'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import type { Lesson, Topic } from './lessons'
import { Timecodes, type Chapter } from './timecodes'
import { Input } from './ui/input'
import { Textarea } from './ui/textarea'
import { Progress } from './ui/progress'

export function DeleteMaterial({ item, close, disabled }: { item: Topic | Lesson; close: () => void; disabled: boolean }) {
  const remove = useAction(close)
  const topic = 'lessons' in item
  const label = topic ? 'Удалить тему' : 'Удалить урок'
  return <Confirm title={label + ' «' + item.title + '»?'}
    description={topic && item.lessons.length ? 'Все уроки этой темы тоже будут удалены. Отменить удаление нельзя.' : 'Отменить удаление нельзя.'}
    run={() => remove.mutate({ path: '/api/admin/tutorials/change', body: { kind: topic ? 'topic' : 'lesson', id: item.id, action: 'delete' } })}>
    <button type="button" className="text-sm text-red-400" disabled={disabled || remove.isPending}>{label}</button>
  </Confirm>
}

type Props = {
  topics: { id: string; title: string }[]
  main?: boolean
  lesson?: Lesson
  initialOpen?: boolean
  topicId: string
}

export function LessonUpload(props: Props) {
  const [open, setOpen] = useState(!!props.initialOpen)
  function close() {
    setOpen(false)
    if (props.initialOpen) window.history.replaceState(null, '', '/admin/lessons')
  }
  const [busy, setBusy] = useState(false)
  return <Dialog open={open} onOpenChange={value => { if (!busy) { if (value) setOpen(true); else close() } }}>
    {props.lesson ? <DialogTrigger className="lesson-icon" aria-label={'Изменить урок «' + props.lesson.title + '»'}><Pencil size={17} /></DialogTrigger> :
    <DialogTrigger className={props.main ? "accent-button" : "secondary-button"}><Plus size={16} />{props.main ? "Добавить урок" : "Урок"}</DialogTrigger>}
    <DialogContent className="lesson-dialog upload-dialog" aria-describedby={undefined} showCloseButton={!busy}>
      <DialogTitle>{props.lesson ? 'Изменить урок' : 'Новый видеоурок'}</DialogTitle>
      <UploadForm {...props} setBusy={setBusy} onSaved={close} />
    </DialogContent>
  </Dialog>
}

async function transfer(file: File, update?: (percent: number) => void, signal?: AbortSignal) {
  const upload = crypto.randomUUID()
  const step = 3 * 1024 * 1024
  for (let offset = 0; offset < file.size; offset += step) {
    const part = file.slice(offset, offset + step)
    await api('/api/admin/tutorials/uploads/' + upload + '/' + offset / step, {
      signal, method: 'POST', headers: { 'content-type': 'application/octet-stream' }, body: part,
    })
    update?.(Math.floor((offset + part.size) / file.size * 100))
  }
  return { upload, name: file.name, size: file.size }
}

function UploadForm({ lesson, topics, topicId, onSaved, setBusy }: Props & { onSaved: () => void; setBusy: (busy: boolean) => void }) {
  const [topic, choose] = useState(topicId)
  const [title, rename] = useState(lesson?.title ?? '')
  const [chapters, setChapters] = useState<Chapter[]>(lesson?.chapters ?? [])
  const staged = useRef<{ expires: number; file: Awaited<ReturnType<typeof transfer>> } | null>(null)
  const [analysis, status] = useState('')
  const [duration, measure] = useState(0)
  const [analyzing, pending] = useState(false)
  const [invalid, report] = useState('')
  const [file, pick] = useState<File>()
  const [preview, show] = useState('')
  const [progress, update] = useState(0)
  const [warning, warn] = useState('')
  const client = useQueryClient()
  const toast = useToast()
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  useEffect(() => {
    if (!file) return
    const controller = new AbortController()
    const signal = controller.signal
    async function analyze(video: File) {
      try {
        const expires = Date.now() + 150000
        const uploaded = await transfer(video, update, signal)
        if (signal.aborted) return
        staged.current = { expires, file: uploaded }
        status('Анализируем звук и смены кадров…')
        const result = await api<Chapter[]>('/api/admin/tutorials/analyze', {
          method: 'POST', signal, body: JSON.stringify({ file: uploaded }),
        })
        if (signal.aborted) return
        setChapters(result)
        status(result.length ? 'Проверь найденные главы и их названия.' : 'Границы глав не найдены. Можно сохранить без таймкодов.')
      } catch {
        if (!signal.aborted) status('Анализ не удался. Выбери файл повторно или сохрани без таймкодов.')
      } finally {
        if (!signal.aborted) pending(false)
      }
    }
    void analyze(file)
    return () => controller.abort()
  }, [file])
  function attach(video?: File) {
    if (!video) return
    staged.current = null
    update(0)
    pending(false)
    measure(0)
    report('')
    status('')
    setChapters([])
    if (video.type !== 'video/mp4' || !video.size || video.size > 19 * 1024 * 1024) {
      warn('Выбери MP4 до 19 МБ')
      pick(undefined)
      show('')
      return
    }
    warn('')
    pending(true)
    status('Загружаем видео для анализа…')
    show(URL.createObjectURL(video))
    pick(video)
    if (!title.trim()) rename(video.name.replace(/\.mp4$/i, '').slice(0, 80))
  }
  const save = useMutation({
    mutationFn: async ({ timecodes, description, published }: { timecodes: string; description: string; published: boolean }) => {
      if (!file && lesson) return post('/api/admin/tutorials/change', {
        kind: 'lesson', id: lesson.id, action: 'edit', title, description, timecodes,
      })
      if (!file) throw Error('Выбери видео')
      const cached = staged.current
      staged.current = null
      const uploaded = cached && cached.expires > Date.now() ? cached.file : await transfer(file, update)
      update(100)
      return post<{ id: string }>('/api/admin/tutorials', {
        title, topicId: topic, timecodes, description, published, lessonId: lesson?.id, file: uploaded,
      })
    },
    onSuccess: async (_, { published }) => {
      await Promise.all(['/api/tutorials', '/api/admin/tutorials'].map(path =>
        client.invalidateQueries({ queryKey: [path] })))
      toast(published ? 'Урок опубликован' : 'Черновик сохранён')
      onSaved()
    },
    onSettled: () => setBusy(false),
  })
  const disabled = analyzing || (!!file && !duration) || !!warning || !title.trim() || (!file && !lesson)
  return <form onSubmit={event => {
    event.preventDefault()
    if (save.isPending || disabled) return
    const form = new FormData(event.currentTarget)
    const timecodes = String(form.get('timecodes') ?? '')
    if (duration && timecodes.trim().split(/\r?\n/).some(line =>
      line.trim().split(/\s/)[0].split(':').reduce((n, unit) => n * 60 + Number(unit), 0) >= duration)) {
      report('Таймкод выходит за пределы видео')
      return
    }
    report('')
    const published = lesson?.published ?? (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'publish'
    update(0)
    setBusy(true)
    save.mutate({ timecodes, description: String(form.get('description') ?? ''), published })
  }}>
    <fieldset className="lesson-form" disabled={save.isPending}>
      <div className="upload-media">
      {!file && lesson?.mediaType === 'video' && <LessonMedia path={'/api/admin/tutorials/' + lesson.id + '/media'}
        title={lesson.title} onTime={video => { if (duration !== video.duration) measure(video.duration) }} />}
      {file && preview && <video onLoadedMetadata={e => {
          const video = e.currentTarget
          if (!video.videoWidth || !Number.isFinite(video.duration)) warn('В файле нет видеодорожки')
          else measure(video.duration)
        }} src={preview} controls playsInline aria-label="Предпросмотр"
        onError={() => warn('Видео не открывается. Выбери другой MP4.')} />}
      <label className="lesson-drop" onDragOver={event => event.preventDefault()}
        onDrop={event => { event.preventDefault(); if (!save.isPending) attach(event.dataTransfer.files[0]) }}>
        <UploadCloud size={22} />
        {file || lesson ? 'Заменить видео' : 'Выбери или перетащи видео'}
        <small>MP4 до 19 МБ</small>
        <input type="file" className="sr-only" accept="video/mp4" onChange={event => {
          attach(event.target.files?.[0])
          event.target.value = ''
        }} />
      </label>
      {warning && <p role="alert">{warning}</p>}
      {analysis && <small role="status">{analysis}</small>}
      {file && !analyzing && !warning && !chapters.length && <button type="button" className="textlink"
        onClick={() => attach(new File([file], file.name, { type: file.type }))}>Повторить анализ</button>}
      {analyzing && progress < 100 && <Progress aria-label="Передача видео" value={progress} />}
      {!analyzing && <Timecodes key={preview} chapters={chapters} />}
      {invalid && <p role="alert">{invalid}</p>}
      </div>
      <div className="upload-details">
      <label>Название<Input value={title} onChange={event => rename(event.target.value)} required maxLength={80} /></label>
      {!lesson && <div>Тема<Choice label="Тема урока" value={topic} change={choose}
        options={Object.fromEntries(topics.map(item => [item.id, item.title]))} /></div>}
      <label>Описание<Textarea name="description" defaultValue={lesson?.description} rows={3} maxLength={850} placeholder="Что разберём в уроке" /></label>
      </div>
      {file && <small>ХАБ отправит видео тебе в Telegram. Опубликованный урок появится в кабинете и в боте.</small>}
      {save.isPending && file && <div role="status">{progress === 100 ? 'Сохраняем урок…' : 'Загружаем видео · ' + progress + '%'}
        <Progress aria-label="Загрузка видео" value={progress} /></div>}
      {save.error && <p role="alert">{save.error.message}</p>}
    </fieldset>
      <div className="lesson-tools">
        {lesson && <DeleteMaterial item={lesson} close={onSaved} disabled={save.isPending} />}
        {lesson ? <button className="accent-button" disabled={disabled || save.isPending}>Сохранить</button> : <>
        <button className="secondary-button" disabled={disabled || save.isPending}>В черновики</button>
        <button className="accent-button" value="publish" disabled={disabled || save.isPending}>Опубликовать</button></>}
      </div>
  </form>
}
