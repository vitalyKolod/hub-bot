'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bookmark, Check, ChevronDown, Flower2, Link2, Mountain, MousePointer2, Orbit, Pause, Play, RotateCcw, Send, Tags, Video, X } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import './stories.css'

const slides = [
  { scene: 'filter', title: 'Найди фон по теме', text: <>Открой <b>«Тематика»</b> и выбери, например, «Космос». В библиотеке останутся только подходящие паки.</> },
  { scene: 'preview', title: 'Посмотри в движении', text: <>Открой карточку пака. В <b>предпросмотре</b> можно оценить движение фона до скачивания.</> },
  { scene: 'save', title: 'Сохрани на потом', text: <>Нажми на закладку в углу пака. Он появится в <b>«Избранном»</b>.</> },
  { scene: 'request', title: 'Не нашёл нужный пак?', text: <>Нажми <b>«Запрос на загрузку»</b>, вставь ссылку и выбери качество. Следи за статусом в «Запросах».</> },
] as const

function Demo({ scene, paused }: { scene: typeof slides[number]['scene']; paused: boolean }) {
  const film = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    if (paused) film.current?.pause()
    else film.current?.play().catch(() => {})
  }, [paused])
  return <div className="story-demo" data-scene={scene} data-paused={paused} aria-hidden>
    {scene === 'filter' ? <div className="demo-filter">
      <div><Tags/>Тематика<ChevronDown/></div>
      <div><Mountain/>Природа</div>
      <div className="demo-choice"><Orbit/>Космос<Check/></div>
      <div><Flower2/>Цветы</div>
    </div> : scene === 'request' ? <div className="demo-request">
      <strong>Запрос на загрузку</strong>
      <div><Link2/>procontent.com/…</div>
      <div><span>Full HD</span><span><Check/>4K</span></div>
      <div><Send/>Отправить запрос</div>
    </div> : <div className="demo-pack">
      <video ref={film} src="/media/hub-orbit.mp4" muted playsInline loop/>
      <span>Orbit</span>
      <div className="demo-bookmark"><Bookmark/></div>
      {scene === 'preview' ? <div className="demo-play"><Play fill="currentColor"/></div> :
        <div className="demo-saved"><Check/>В избранном</div>}
    </div>}
    <div className="demo-pointer"><MousePointer2 fill="white" stroke="#181818"/></div>
  </div>
}

// Two full cursor demonstrations per slide. A user's own clip sets its own duration.
const demoDuration = 9600

function DemoProgress({ paused, complete }: { paused: boolean; complete: () => void }) {
  const bar = useRef<HTMLSpanElement>(null)
  const elapsed = useRef(0)
  useEffect(() => {
    if (paused) return
    let previous = performance.now()
    let frame: number
    function tick(now: number) {
      elapsed.current += Math.max(0, now - previous)
      previous = now
      const progress = Math.min(1, elapsed.current / demoDuration)
      if (bar.current) bar.current.style.transform = `scaleX(${progress})`
      if (progress === 1) complete()
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [paused, complete])
  return <span ref={bar}/>
}

export function UpdateStories() {
  const router = useRouter()
  const [index, setIndex] = useState(0)
  const [paused, pause] = useState(() => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [direction, setDirection] = useState<'back' | 'next'>('next')
  const [clips, setClips] = useState<Record<number, string>>({})
  const [hidden, setHidden] = useState(false)
  const [finished, finish] = useState(false)
  const [restart, replay] = useState(0)
  const [holding, hold] = useState(false)
  const stopped = paused || holding || hidden || finished
  const videoBar = useRef<HTMLSpanElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const [failed, setFailed] = useState(false)
  const urls = useRef(new Set<string>())
  const start = useRef<{x:number;y:number} | null>(null)
  useEffect(() => {
    const active = urls.current
    const visibility = () => setHidden(document.hidden)
    visibility()
    document.addEventListener('visibilitychange', visibility)
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const changeMotion = () => pause(motion.matches)
    motion.addEventListener('change', changeMotion)
    return () => {
      document.removeEventListener('visibilitychange', visibility)
      motion.removeEventListener('change', changeMotion)
      active.forEach(url => URL.revokeObjectURL(url))
      active.clear()
    }
  }, [])
  const slide = slides[index]
  const last = index === slides.length - 1
  const clip = clips[index]
  useEffect(() => {
    if (!clip || !video.current) return
    if (hidden) video.current.pause()
  }, [hidden, clip])
  const move = useCallback((to: number) => {
    if (to < 0 || to >= slides.length) return
    finish(false)
    hold(false)
    if (to === index) replay(n => n + 1)
    setFailed(false)
    setDirection(to > index ? 'next' : 'back')
    setIndex(to)
  }, [index])
  const complete = useCallback(() => {
    if (last) finish(true)
    else move(index + 1)
  }, [last, index, move])
  function changeClip(file?: File) {
    if (clip) { URL.revokeObjectURL(clip); urls.current.delete(clip) }
    const next = file ? URL.createObjectURL(file) : ''
    if (next) urls.current.add(next)
    setFailed(false)
    finish(false)
    pause(false)
    setClips(old => ({ ...old, [index]: next }))
  }
  return <Dialog open onOpenChange={open => { if (!open) router.replace('/news') }}>
    <DialogContent className="update-stories" showCloseButton={false}
      onOpenAutoFocus={e => { e.preventDefault(); (e.currentTarget as HTMLElement).focus() }}
      onKeyDown={e => {
        if (e.target instanceof HTMLVideoElement) return
        if (e.key === 'ArrowRight') move(index + 1)
        if (e.key === 'ArrowLeft') move(index - 1)
      }}>
      <div className="story-progress">
        {slides.map(({scene,title}, i) => <button key={scene} aria-label={title} aria-current={index === i ? 'step' : undefined}
          data-past={i < index} onClick={() => move(i)}>
          {i === index && (clip ? <span key={clip} ref={videoBar}/> :
            <DemoProgress key={restart} paused={stopped} complete={complete}/>)}
        </button>)}
      </div>
      <header>
        <span>Что нового в ХАБе</span>
        <span>{index + 1} / {slides.length}</span>
        <DialogClose aria-label="Закрыть"><X size={19}/></DialogClose>
      </header>
      <div className="story-swipe" key={slide.scene + restart} data-direction={direction}
        onPointerDown={e => {
          if (!e.isPrimary || e.button !== 0 || (e.target as Element).closest('button, video[controls]')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          start.current = { x: e.clientX, y: e.clientY }
          hold(true)
        }}
        onLostPointerCapture={() => { start.current = null; hold(false) }}
        onPointerUp={e => {
          if (!start.current || !e.isPrimary) return
          const dx = e.clientX - start.current.x
          const dy = e.clientY - start.current.y
          start.current = null
          hold(false)
          if (Math.abs(dx) > Math.max(38, Math.abs(dy) * 1.4)) move(index + (dx < 0 ? 1 : -1))
        }}>
        <div className="story-frame">
          {clip ? failed ? <p role="alert">Видео не открылось. Попробуй MP4.</p> :
            <video key={clip} ref={video} src={clip} controls playsInline muted autoPlay={!paused && !hidden}
              onTimeUpdate={e => {
                const { duration, currentTime } = e.currentTarget
                if (videoBar.current && duration > 0) videoBar.current.style.transform = `scaleX(${currentTime / duration})`
              }}
              onEnded={complete} onError={() => setFailed(true)}/> :
            <><Demo scene={slide.scene} paused={stopped}/>
              <button className="story-pause" aria-label={finished ? 'Повторить' : paused ? 'Продолжить показ' : 'Пауза'}
                onClick={() => finished ? move(index) : pause(!paused)}>
                {finished ? <RotateCcw size={15}/> : paused ? <Play size={15}/> : <Pause size={15}/>}
              </button></>}
        </div>
        <div aria-live="polite" className="story-copy">
          <DialogTitle>{slide.title}</DialogTitle>
          <DialogDescription>{slide.text}</DialogDescription>
        </div>
      </div>
      <footer>
        {index > 0 && <button className="secondary-button" onClick={() => move(index-1)}>Назад</button>}
        <button className="accent-button" onClick={() => last ? router.push('/library') : move(index+1)}>
          {last ? 'Открыть библиотеку' : 'Вперёд'}
        </button>
      </footer>
      <div className="story-preview-tools">
        <label><Video size={15}/>{clip ? 'Заменить видео' : 'Примерить своё видео'}
          <input type="file" className="sr-only" accept="video/*" onClick={() => { pause(true); video.current?.pause() }} onChange={e => {
            const file = e.target.files?.[0]
            if (file) changeClip(file)
            e.target.value = ''
          }}/>
        </label>
        {clip && <button onClick={() => changeClip()}><RotateCcw size={14}/>Вернуть демо</button>}
      </div>
    </DialogContent>
  </Dialog>
}
