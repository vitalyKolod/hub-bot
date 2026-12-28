'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Bookmark, Check, ChevronDown, Flower2, Link2, Mountain, MousePointer2, Orbit, Pause, Play, RotateCcw, Send, Tags, Video, X } from 'lucide-react'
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

export function UpdateStories() {
  const router = useRouter()
  const [index, setIndex] = useState(0)
  const [paused, pause] = useState(() => typeof window !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [direction, setDirection] = useState<'back' | 'next'>('next')
  const [clips, setClips] = useState<Record<number, string>>({})
  const [failed, setFailed] = useState(false)
  const urls = useRef(new Set<string>())
  const start = useRef<{x:number;y:number} | null>(null)
  useEffect(() => {
    const active = urls.current
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    const changeMotion = () => pause(motion.matches)
    motion.addEventListener('change', changeMotion)
    return () => {
      motion.removeEventListener('change', changeMotion)
      active.forEach(url => URL.revokeObjectURL(url))
      active.clear()
    }
  }, [])
  const slide = slides[index]
  const last = index === slides.length - 1
  const clip = clips[index]
  function move(to: number) {
    if (to < 0 || to >= slides.length) return
    setFailed(false)
    setDirection(to > index ? 'next' : 'back')
    setIndex(to)
  }
  function changeClip(file?: File) {
    if (clip) { URL.revokeObjectURL(clip); urls.current.delete(clip) }
    const next = file ? URL.createObjectURL(file) : ''
    if (next) urls.current.add(next)
    setFailed(false)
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
          data-past={i < index} onClick={() => move(i)}/>)}
      </div>
      <header>
        <span>Что нового в ХАБе</span>
        <span>{index + 1} / {slides.length}</span>
        <DialogClose aria-label="Закрыть"><X size={19}/></DialogClose>
      </header>
      <div className="story-swipe" key={slide.scene} data-direction={direction} onTouchStart={e => {
        const t = e.touches[0]
        start.current = e.touches.length === 1 ? {x:t.clientX,y:t.clientY} : null
      }} onTouchCancel={() => { start.current = null }} onTouchEnd={e => {
        if (!start.current) return
        const dx = e.changedTouches[0].clientX - start.current.x
        const dy = e.changedTouches[0].clientY - start.current.y
        start.current = null
        if (Math.abs(dx) > Math.max(42, Math.abs(dy)*1.4)) move(index + (dx < 0 ? 1 : -1))
      }}>
        <div className="story-frame">
          {clip ? failed ? <p role="alert">Видео не открылось. Попробуй MP4.</p> :
            <video src={clip} controls playsInline muted autoPlay={!paused} loop onError={() => setFailed(true)}/> :
            <><Demo scene={slide.scene} paused={paused}/>
              <button className="story-pause" aria-label={paused ? 'Продолжить показ' : 'Пауза'} onClick={() => pause(!paused)}>
                {paused ? <Play size={15}/> : <Pause size={15}/>}
              </button></>}
        </div>
        <div aria-live="polite" className="story-copy">
          <DialogTitle>{slide.title}</DialogTitle>
          <DialogDescription>{slide.text}</DialogDescription>
        </div>
      </div>
      <footer>
        <button aria-label="Назад" disabled={!index} onClick={() => move(index-1)}><ArrowLeft size={19}/></button>
        <button className="accent-button" onClick={() => last ? router.push('/library') : move(index+1)}>
          {last ? 'Открыть библиотеку' : 'Дальше'}<ArrowRight size={17}/>
        </button>
      </footer>
      <div className="story-preview-tools">
        <label><Video size={15}/>{clip ? 'Заменить видео' : 'Примерить своё видео'}
          <input type="file" className="sr-only" accept="video/*" onChange={e => {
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
