'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { Dialog as Viewer } from 'radix-ui'
import { Clock, Download, FileText, Play, Send, X } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { fetchFile, FileButton } from './flow'
import { ChatVideo } from './chat-video'
import { VoicePlayer } from './voice'

const titles = { image: 'Фото', video: 'Видео', voice: 'Аудио', document: 'Файл' }
function mediaKind(type: string, mime: string, name: string) {
  if (type === 'image' || /^image\/(jpe?g|png|webp|gif)(;|$)/i.test(mime) ||
    /\.(jpe?g|png|webp|gif)$/i.test(name)) return 'image'
  if (type === 'video' || mime.startsWith('video/') || /\.(mov|mp4|webm)$/i.test(name)) return 'video'
  if (type === 'voice' || mime.startsWith('audio/')) return 'voice'
  return 'document'
}

export function AttachmentDialog({ file, initial, busy, error, cancel, confirm, staging = false }: {
  file: File
  initial: string
  busy: boolean
  error?: string
  cancel: () => void
  confirm: (text: string) => void
  staging?: boolean
}) {
  const kind = mediaKind('', file.type, file.name)
  const [src, setSrc] = useState('')
  const preview = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    const url = URL.createObjectURL(file)
    setSrc(url)
    return () => URL.revokeObjectURL(url)
  }, [file])
  const [caption, setCaption] = useState(initial)
  const [failed, setFailed] = useState(false)
  const over = caption.length > 1000
  const submit = () => { if (!over && !busy) confirm(caption) }
  return <Dialog open onOpenChange={open => { if (!open && !busy) cancel() }}>
    <DialogContent className="chat-media-dialog" aria-describedby={undefined}
      showCloseButton={!busy} onOpenAutoFocus={e => { if (window.matchMedia('(pointer: coarse)').matches) e.preventDefault() }}>
      <DialogTitle>{staging ? 'Добавить' : 'Отправить'} {titles[kind].toLowerCase()}</DialogTitle>
      <div ref={preview} className="chat-stage">
        {failed || kind === 'document' ? <div className="chat-document">
          <FileText size={30} />{file.name}
          <span>{failed ? 'Предпросмотр недоступен' : Math.ceil(file.size / 1024) + ' КБ'}</span>
        </div> : src && (kind === 'image'
          ? <Image unoptimized src={src} width={760} height={540} alt={file.name} onError={() => setFailed(true)} />
          : kind === 'video' ? <ChatVideo src={src} fail={() => setFailed(true)} />
          : <VoicePlayer src={src} blob={file} fail={() => setFailed(true)} />)}
      </div>
      <div className="chat-caption">
        <Textarea aria-label="Подпись" placeholder="Добавить подпись…" rows={1}
          value={caption} disabled={busy} maxLength={1000} onChange={e => setCaption(e.target.value)}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !window.matchMedia('(pointer: coarse)').matches) {
              e.preventDefault()
              submit()
            }
          }} />
        <button type="button" className="accent-button" disabled={busy || over} onClick={submit}>
          {busy ? <Clock size={17} aria-label="Отправляется" /> : staging ? 'Добавить' : <><Send size={17} />Отправить</>}
        </button>
      </div>
      {(over || error) && <p role="alert">{over ? 'Сократи подпись до 1 000 символов' : error}</p>}
    </DialogContent>
  </Dialog>
}

export function MessageMedia({ path, type, name, mime, caption }: {
  path: string; type: string; name: string; mime: string; caption?: string | null
}) {
  const kind = mediaKind(type, mime, name)
  const [media, setMedia] = useState<{ src: string; blob: Blob }>()
  const [failed, setFailed] = useState(false)
  const placeholder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (kind === 'document' || !placeholder.current) return
    const controller = new AbortController()
    let url = ''
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      void fetchFile(path, undefined, controller.signal).catch(error => {
        if (controller.signal.aborted || kind !== 'image') throw error
        return fetchFile(path, undefined, controller.signal)
      }).then(file => {
        if (controller.signal.aborted) return
        const ext = name.split('.').pop()?.toLowerCase()
        const format = kind === 'image' && /^(jpg|jpeg|png|gif|webp)$/.test(ext || '')
          ? 'image/' + (ext === 'jpg' ? 'jpeg' : ext)
          : mime || (/\.mov$/i.test(name) ? 'video/quicktime' : '')
        const blob = (!file.type || file.type === 'application/octet-stream') && /^(audio|video|image)\//.test(format)
          ? file.slice(0, file.size, format) : file
        url = URL.createObjectURL(blob)
        setMedia({ src: url, blob })
      }).catch(() => { if (!controller.signal.aborted) setFailed(true) })
    }, { rootMargin: '200px' })
    observer.observe(placeholder.current)
    return () => {
      controller.abort()
      observer.disconnect()
      if (url) URL.revokeObjectURL(url)
    }
  }, [path, kind, mime, name])
  if (kind === 'document' || (!media && failed)) return <FileButton path={path} label={name} />
  if (!media) return <div ref={placeholder} className="skeleton h-10 w-36" />
  const { src, blob } = media
  if (failed) return <a className="media-download" href={src} download={name}><Download size={18} />Скачать {titles[kind].toLowerCase()}</a>
  if (kind === 'voice') return <VoicePlayer src={src} blob={blob} fail={() => setFailed(true)} />
  return <MediaViewer kind={kind} src={src} name={name} caption={caption} fail={() => setFailed(true)} />
}

export function MediaViewer({ kind, src, name, caption, fail, guide }: {
  guide?: boolean
  kind: 'image' | 'video'
  src: string
  name: string
  caption?: string | null
  fail?: () => void
}) {
  const [open, setOpen] = useState(false)
  const [hidden, setHidden] = useState(false)
  const gesture = useRef<{ id: number; x: number; y: number } | null>(null)

  function reset(node: HTMLElement) {
    gesture.current = null
    node.removeAttribute('data-dragging')
    node.style.removeProperty('--offset')
  }

  return <Viewer.Root open={open} onOpenChange={value => {
    setOpen(value)
    setHidden(false)
    gesture.current = null
  }}>
    <Viewer.Trigger className="media-thumb" aria-label={guide ? 'Увеличить — ' + name : 'Открыть ' + titles[kind].toLowerCase()}>
      {kind === 'image' ? <Image unoptimized width={340} height={260} src={src} alt={name} onError={fail} />
        : <><video muted playsInline preload="metadata" src={src} onError={fail} /><span><Play size={22} fill="currentColor" /></span></>}
    </Viewer.Trigger>
    <Viewer.Portal>
      <Viewer.Overlay className="viewer-shade" />
      <Viewer.Content className="media-viewer" data-guide={guide} aria-describedby={undefined} data-hidden={hidden || undefined}
        onClick={e => {
          if (e.target === e.currentTarget) setOpen(false)
          else if ((e.target as Element).tagName === 'IMG') setHidden(value => !value)
        }}
        onPointerDown={e => {
          e.stopPropagation()
          if (!e.isPrimary) return reset(e.currentTarget)
          if (e.pointerType === 'mouse' || (e.target as Element).closest('a,button,p,.video-controls')) return
          if (e.target instanceof HTMLVideoElement && e.clientY > e.target.getBoundingClientRect().bottom - 60) return
          gesture.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
        }}
        onPointerMove={e => {
          const start = gesture.current
          if (!start || start.id !== e.pointerId) return
          const dy = e.clientY - start.y
          if (Math.abs(dy) < 8 && !e.currentTarget.dataset.dragging) return
          if (Math.abs(dy) < Math.abs(e.clientX - start.x)) return reset(e.currentTarget)
          e.currentTarget.dataset.dragging = 'true'
          e.currentTarget.style.setProperty('--offset', dy + 'px')
        }}
        onPointerCancel={e => reset(e.currentTarget)}
        onPointerUp={e => {
          const start = gesture.current
          if (!start || start.id !== e.pointerId) return
          const distance = Math.abs(e.clientY - start.y)
          if (distance > 68 && distance > Math.abs(e.clientX - start.x)) setOpen(false)
          reset(e.currentTarget)
        }}>
        <Viewer.Title className="sr-only">{titles[kind]}</Viewer.Title>
        {kind === 'image'
          ? <Image className="viewer-content" unoptimized width={1280} height={960} src={src} alt={name}
              draggable={false} onError={fail} onLoad={e => {
                const img = e.currentTarget
                img.style.setProperty('--ratio', String(img.naturalWidth / img.naturalHeight))
              }} />
          : <ChatVideo viewer src={src} fail={fail!} />}
        <Viewer.Close className="viewer-control viewer-close" aria-label="Закрыть"><X /></Viewer.Close>
        {caption && <p className="viewer-caption">{caption}</p>}
        {!guide && <a className="viewer-control viewer-download" href={src} download={name} aria-label="Скачать оригинал">
          <Download size={21} />
        </a>}
      </Viewer.Content>
    </Viewer.Portal>
  </Viewer.Root>
}
