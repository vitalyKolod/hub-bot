'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Bold, Copy, Eye, GalleryHorizontalEnd, Plus, Trash2, Upload, Video, X } from 'lucide-react'
import { linkAllowed, type StorySlide } from '@/lib/announcement'
import { useAction } from '@/lib/data'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog'
import { Demo, librarySlides, StoryText, UpdateStories } from './update-stories'
import { readPhoto } from './message-document'
import { useToast } from './toast'
import './story-editor.css'

type Draft = { id: string; title: string; slides: StorySlide[] }
const blank: StorySlide = { title:'', text:'', seconds:7, scene:'text' }
const scenes = { text:'Типографика', photo:'Изображение', video:'Видео', filter:'Тематика', preview:'Предпросмотр пака', save:'Избранное', request:'Запрос на загрузку' }

function clock(seconds: number) {
  const ticks = Math.max(1, Math.round(seconds * 10))
  return Math.floor(ticks / 600) + ':' + String(Math.floor(ticks / 10) % 60).padStart(2,'0') +
    (ticks % 10 ? ',' + ticks % 10 : '')
}

function videoSource(src?: string) {
  return !!src && (src.startsWith('data:video/mp4;base64,') || (src.startsWith('https://') && linkAllowed(src)))
}

// Read only metadata, including on mobile where the side preview is hidden.
function VideoTiming({ src, report }: { src: string; report: (src: string, seconds: number) => void }) {
  useEffect(() => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    const timeout = window.setTimeout(() => report(src,-1), 20000)
    const start = window.setTimeout(() => {
      video.onloadedmetadata = () => {
        const duration = video.duration
        report(src, Number.isFinite(duration) && duration > 0 ? duration : -1)
      }
      video.onerror = () => report(src,-1)
      video.src = src
    }, src.startsWith('https:') ? 450 : 0)
    return () => {
      clearTimeout(start)
      clearTimeout(timeout)
      video.onloadedmetadata = video.onerror = null
      video.removeAttribute('src')
      video.load()
    }
  }, [src,report])
  return null
}

async function readVideo(file: File) {
  if (file.type !== 'video/mp4' || file.size > 2900000) throw Error('Для видео больше 2,9 МБ вставь прямую HTTPS-ссылку на MP4.')
  return new Promise<string>((resolve,reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('Не удалось прочитать видео'))
    reader.readAsDataURL(file)
  })
}

export function StoryEditor({ draft }: { draft?: Draft }) {
  const [open, show] = useState(false)
  const [saved, save] = useState<Draft>()
  return <Dialog open={open} onOpenChange={v => { if (v) show(true) }}>
    <DialogTrigger className={draft ? 'secondary-button' : 'news-format story-format'}>
      {draft ? saved ? 'Продолжить правку' : 'Изменить сторис' : <>
        <GalleryHorizontalEnd size={22}/>
        <span>{saved ? 'Продолжить сторис' : 'Создать сторис'}
          <small>{saved ? 'Черновик до перезагрузки страницы' : 'Видео, фото и текст на экранах, которые можно листать'}</small>
        </span>
      </>}
    </DialogTrigger>
    {open && <Composer initial={saved || draft} close={next => { save(next); show(false) }}/>}
  </Dialog>
}

function Composer({initial,close}:{initial?: Draft; close:(next?: Draft)=>void}) {
  const [slides,setSlides] = useState(() => (initial?.slides || [blank]).map(s => s.scene === 'video' ? {...s, seconds:0} : s))
  const report = useCallback((src: string, seconds: number) => {
    setSlides(list => list.map(s => s.scene === 'video' && s.src === src && !s.seconds ? {...s, seconds} : s))
  }, [])
  const pending = new Set(slides.flatMap(s => s.scene === 'video' && !s.seconds && s.src && videoSource(s.src) ? [s.src] : []))
  const total = slides.every(s => s.seconds > 0) ? slides.reduce((sum,s) => sum + s.seconds, 0) : 0
  const [title,rename] = useState(initial?.title || '')
  const [index,select] = useState(0)
  const [preview,play] = useState(false)
  const [importing,importText] = useState(false)
  const [source,write] = useState('')
  const [loading,load] = useState(false)
  const [confirm,ask] = useState(false)
  const [requestId] = useState(() => crypto.randomUUID())
  const text = useRef<HTMLTextAreaElement>(null)
  const tabs = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const row = tabs.current
    const button = row?.children[index] as HTMLElement | undefined
    if (!row || !button) return
    const offset = button.getBoundingClientRect().left - row.getBoundingClientRect().left
    if (offset < 0 || offset + button.offsetWidth > row.clientWidth)
      row.scrollLeft += offset - (row.clientWidth - button.offsetWidth) / 2
  }, [index])
  const toast = useToast()
  const id = initial?.id || ''
  const send = useAction(() => { close(); toast(id ? 'История обновлена' : 'История опубликована в ХАБе') })
  const slide = slides[index]
  const busy = loading || send.isPending
  const full = slides.length >= 12
  const fresh = slides.length === 1 && !slide.title && !slide.text && !slide.src
  const heading = title.trim() || slides[0].title.trim()
  const body = { kind:'update', title:heading, requestId, telegram:false, ...(id && {action:'edit'}),
    content:{ stories:slides, order:['title','message','cover','buttons'], message:[], buttons:[] } }
  function change(patch: Partial<StorySlide>) {
    setSlides(list => list.map((item,i) => i === index ? {...item,...patch} : item))
  }
  function move(to: number) {
    const next = [...slides]
    next.splice(index,1)
    next.splice(to,0,slide)
    setSlides(next)
    select(to)
  }
  function add(items: StorySlide[], replace = false) {
    const next = replace ? [] : [...slides]
    const at = replace ? 0 : index+1
    next.splice(at,0,...items)
    setSlides(next)
    select(at)
  }
  function split() {
    const items = source.trim().split(/\n\s*\n/).map(block => {
      const [title,...lines] = block.trim().split('\n')
      const text = lines.join('\n').trim()
      return { ...blank,title,text,seconds:Math.min(30,Math.max(5,Math.ceil(block.length/15))) }
    })
    if (!source.trim() || items.length > 12 || items.some(s => s.title.length > 70 || s.text.length > 260))
      return toast('До 12 экранов. На каждом до 70 знаков в заголовке и 260 в тексте.')
    add(items,true)
    importText(false)
  }
  function bold() {
    const field = text.current
    if (!field) return
    const a = field.selectionStart, b = field.selectionEnd
    if (a === b) return toast('Выдели фрагмент текста')
    if (slide.text.length > 256) return toast('Для выделения нужны ещё 4 знака')
    change({text:slide.text.slice(0,a)+'**'+slide.text.slice(a,b)+'**'+slide.text.slice(b)})
    field.focus()
  }
  async function upload(file: File, video = slide.scene === 'video') {
    load(true)
    try {
      const src = video ? await readVideo(file) : (await readPhoto(file)).src
      change(video ? {scene:'video',src,seconds:0} : {src})
    } catch (error) { toast(error instanceof Error ? error.message : 'Не удалось прочитать файл') }
    finally { load(false) }
  }
  function review(publish: boolean) {
    const waiting = slides.findIndex(s => s.scene === 'video' && s.seconds <= 0)
    if (waiting >= 0) {
      select(waiting)
      return toast(pending.has(slides[waiting].src || '') ? 'Определяем длительность видео…' : 'Проверь видео на экране ' + (waiting+1))
    }
    const bad = slides.findIndex(s => !s.title.trim() || (s.scene === 'photo' && !s.src))
    if (bad >= 0) {
      select(bad)
      return toast('Экран '+(bad+1)+ (slides[bad].title.trim() ? '. Добавь изображение.' : '. Введи заголовок.'))
    }
    if (!publish) return play(true)
    if (new Blob([JSON.stringify(body)]).size > 4000000) return toast('История больше 4 МБ. Уменьши фото или замени видео ссылкой.')
    ask(true)
  }
  function leave() {
    if (!busy) close(!fresh || title ? {id,title,slides} : undefined)
  }
  return <DialogContent className="story-studio" showCloseButton={false} aria-describedby={undefined}
    onEscapeKeyDown={e=>{e.preventDefault();leave()}} onInteractOutside={e=>e.preventDefault()}>
    <header><DialogTitle>{id ? 'Редактор сторис' : 'Новая сторис'}</DialogTitle>
      <span className="studio-total" aria-live="polite">Всего {total ? clock(total) : '—'}</span>
      <button aria-label="Закрыть редактор" disabled={busy} onClick={leave}><X size={20}/></button></header>
    {[...pending].map((src,i) => <VideoTiming key={i} src={src} report={report}/>)}
    <fieldset disabled={busy}>
      <div className="studio-fields">
        {fresh && <div className="studio-start">
          <button onClick={()=>importText(true)}>Из текста</button>
          <button onClick={()=>{add(librarySlides,true)}}>Шаблон «Библиотека»</button>
        </div>}
        <div ref={tabs} className="studio-tabs">
          {slides.map((s,i)=><button key={i} aria-pressed={i===index} title={s.title} aria-label={'Экран '+(i+1)}
            onClick={()=>select(i)}>{i+1}</button>)}
          <button aria-label="Добавить экран" disabled={full} onClick={()=>add([blank])}><Plus size={17}/>Добавить экран</button>
        </div>
        <div className="studio-tools"><strong>Экран {index+1} из {slides.length}</strong>
          <button aria-label="Переместить влево" disabled={!index} onClick={()=>move(index-1)}><ArrowLeft/></button>
          <button aria-label="Переместить вправо" disabled={index===slides.length-1} onClick={()=>move(index+1)}><ArrowRight/></button>
          <button aria-label="Дублировать" disabled={full} onClick={()=>add([slide])}><Copy/></button>
          <button aria-label="Удалить экран" disabled={slides.length===1} onClick={()=>{setSlides(slides.filter((_,i)=>i!==index));select(Math.min(index,slides.length-2))}}><Trash2/></button>
        </div>
        {slide.scene !== 'video' && <label className="studio-upload"><Video size={16}/>{loading ? 'Загрузка…' : 'Добавить видео'}
          <input type="file" className="sr-only" accept="video/mp4" onChange={e=>{const f=e.target.files?.[0]; if(f) void upload(f,true);e.target.value=''}}/></label>}
        <label>Заголовок экрана<input required placeholder="Что изменилось?" maxLength={70} value={slide.title} onChange={e=>change({title:e.target.value})}/></label>
        <div><div className="studio-tools"><label htmlFor="slide-text">Текст (по желанию)</label><small>{slide.text.length}/260</small>
          <button title="Выделить жирным" aria-label="Выделить жирным" onClick={bold}><Bold/></button></div>
          <textarea ref={text} id="slide-text" rows={3} maxLength={260} placeholder="Коротко расскажи, как это работает" value={slide.text} onChange={e=>change({text:e.target.value})}/></div>
        <div className="studio-options">
          <label>Оформление<select value={slide.scene} onChange={e=>change({scene:e.target.value as StorySlide['scene'],src:undefined,
            seconds:e.target.value === 'video' ? 0 : slide.scene === 'video' ? blank.seconds : slide.seconds})}>
            {Object.entries(scenes).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
          {slide.scene === 'video' && <div className="studio-runtime">По видео<output>{slide.seconds > 0 ? clock(slide.seconds) : '—'}</output></div>}
          {slide.scene !== 'video' && <label>Время<select value={slide.seconds} onChange={e=>change({seconds:Number(e.target.value)})}>
            {Array.from(new Set([3,5,7,9.6,12,15,20,30,slide.seconds])).sort((a,b)=>a-b).map(n=><option key={n} value={n}>{n.toLocaleString('ru')} с</option>)}</select></label>}
        </div>
        {(slide.scene==='photo'||slide.scene==='video') && <label className="studio-upload"><Upload size={15}/>{loading ? 'Загрузка…' : slide.src ? 'Заменить файл' : slide.scene==='video' ? 'Выбрать MP4 до 2,9 МБ' : 'Выбрать изображение'}
          <input type="file" className="sr-only" accept={slide.scene==='video'?'video/mp4':'image/png,image/jpeg,image/webp,image/gif'} onChange={e=>{const f=e.target.files?.[0]; if(f) void upload(f);e.target.value=''}}/></label>}
        {slide.scene==='video' && <label>Или прямая ссылка на видео<input type="url" placeholder="https://…" value={slide.src?.startsWith('data:')?'':slide.src || ''} onChange={e=>change({src:e.target.value.trim(),seconds:0})}/></label>}
        {slide.scene === 'video' && slide.src && slide.seconds <= 0 && <p role="status" className="studio-status">
          {pending.has(slide.src) ? 'Определяем длительность…' : 'Не удалось прочитать видео. Выбери другой MP4 или проверь прямую ссылку.'}
        </p>}
        <details className="studio-name">
          <summary>В новостях и уведомлениях · {heading || 'Заголовок первого экрана'}</summary>
          <label>Другое название (по желанию)<input value={title} onChange={e=>rename(e.target.value)} maxLength={90} placeholder={slides[0].title || 'Заголовок первого экрана'}/></label>
        </details>
      </div>
      <aside><div className="story-frame"><Demo key={index+slide.scene} slide={slide.scene==='video' && slide.seconds <= 0 ? blank : slide} paused={preview||confirm}/></div>
        <div className="story-copy">{slide.scene!=='text' && <strong>{slide.title}</strong>}<p><StoryText text={slide.text}/></p></div>
      </aside>
    </fieldset>
    <footer><button disabled={busy} className="secondary-button" onClick={()=>review(false)}><Eye size={16}/>Просмотр</button>
      <button disabled={busy} className="accent-button" onClick={()=>review(true)}>{id?'Сохранить':'Опубликовать сторис'}</button></footer>
    {preview && <UpdateStories preview slides={slides} title={heading} close={()=>play(false)}/>}
    <Dialog open={importing} onOpenChange={importText}><DialogContent className="studio-mini">
      <DialogTitle>История из текста</DialogTitle><DialogDescription>Раздели экраны пустой строкой. Первая строка каждого экрана станет заголовком. Время подберётся по длине текста.</DialogDescription>
      <textarea rows={9} aria-label="Исходный текст" value={source} onChange={e=>write(e.target.value)} placeholder={'Новая тематика\nВыбирай фоны по настроению.\n\nИзбранное\nСохраняй паки на потом.'}/>
      <button className="accent-button" onClick={split}>Разбить на экраны</button>
    </DialogContent></Dialog>
    <Dialog open={confirm} onOpenChange={v=>{if (!send.isPending) ask(v)}}><DialogContent className="studio-mini">
      <DialogTitle>{id?'Сохранить изменения?':'Опубликовать сторис?'}</DialogTitle>
      <DialogDescription>«{heading}» появится в новостях и уведомлениях ХАБа с кнопкой «Смотреть историю». В Telegram ничего не отправится.</DialogDescription>
      {send.error && <p role="alert">{send.error.message}</p>}
      <button className="accent-button" disabled={send.isPending} onClick={()=>send.mutate({path:id?'/api/admin/news/'+id:'/api/admin/announcements',body})}>{id?'Сохранить':'Опубликовать для всех'}</button>
    </DialogContent></Dialog>
  </DialogContent>
}
