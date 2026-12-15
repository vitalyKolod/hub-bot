'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { Download, FileText, Play, Send } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { fetchFile, FileButton } from './flow'
import { VoicePlayer } from './voice'

const titles = { image: 'Фото', video: 'Видео', voice: 'Аудио', document: 'Файл' }
function mediaKind(type: string, mime: string, name: string) {
  if (type === 'image' || /^image\/(jpeg|png|webp|gif)$/i.test(mime)) return 'image'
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
          : kind === 'video' ? <video playsInline controls src={src} onError={() => setFailed(true)} />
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
          {!staging && <Send size={17} />}{busy ? 'Отправляем…' : staging ? 'Добавить' : 'Отправить'}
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
      void fetchFile(path, undefined, controller.signal).then(file => {
        if (controller.signal.aborted) return
        const format = mime || (/\.mov$/i.test(name) ? 'video/quicktime' : '')
        const blob = file.type === 'application/octet-stream' && /^(audio|video|image)\//.test(format)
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
  const download = <a className="media-download" href={src} download={name} aria-label="Скачать оригинал"><Download size={18} /></a>
  if (failed) return <a className="media-download" href={src} download={name}><Download size={18} />Скачать {titles[kind].toLowerCase()}</a>
  if (kind === 'voice') return <VoicePlayer src={src} blob={blob} fail={() => setFailed(true)} />
  return <Dialog>
    <DialogTrigger className="media-thumb" aria-label={'Открыть ' + titles[kind].toLowerCase()}>
      {kind === 'image' ? <Image unoptimized width={340} height={260} src={src} alt={name} onError={() => setFailed(true)} />
        : <><video muted playsInline preload="metadata" src={src} onError={() => setFailed(true)} /><span><Play size={22} fill="currentColor" /></span></>}
    </DialogTrigger>
    <DialogContent className="chat-media-dialog media-viewer" aria-describedby={undefined}>
      <DialogTitle>{titles[kind]}</DialogTitle>
      {download}
      <div className="chat-stage">
        {kind === 'image' ? <Image unoptimized width={1280} height={960} src={src} alt={name} />
          : <video controls autoPlay playsInline src={src} onError={() => setFailed(true)} />}
      </div>
      {caption && <p className="media-caption">{caption}</p>}
    </DialogContent>
  </Dialog>
}
