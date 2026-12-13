'use client'
import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Trash2, LoaderCircle } from 'lucide-react'

async function voiceFile(blob: Blob) {
  if (blob.type.startsWith('audio/mp4')) return new File([blob], 'voice.m4a', { type: 'audio/mp4' })
  const context = new AudioContext({ sampleRate: 44100 })
  try {
    const decoded = await context.decodeAudioData(await blob.arrayBuffer())
    const source = decoded.getChannelData(0)
    const { Mp3Encoder } = await import('@breezystack/lamejs')
    const encoder = new Mp3Encoder(1, decoded.sampleRate, 96)
    const parts: ArrayBuffer[] = []
    for (let i = 0; i < source.length; i += 1152) {
      const chunk = Int16Array.from(source.subarray(i, i + 1152), (n) => Math.min(1, Math.max(-1, n)) * 32767)
      parts.push(Uint8Array.from(encoder.encodeBuffer(chunk)).buffer)
    }
    parts.push(Uint8Array.from(encoder.flush()).buffer)
    return new File(parts, 'voice.mp3', { type: 'audio/mpeg' })
  } finally {
    await context.close()
  }
}
export function Voice({
  attach,
  fail,
  lock,
}: {
  attach: (f: File) => void
  fail: (s: string) => void
  lock: (b: boolean) => void
}) {
  const ref = useRef<MediaRecorder | null>(null),
    alive = useRef(true)
  const [state, set] = useState<'ready' | 'busy' | 'live'>('ready'),
    [seconds, tick] = useState(0)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      const r = ref.current
      if (r) {
        r.onstop = null
        r.stream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [])
  useEffect(() => {
    if (state !== 'live') return
    const timer = setInterval(() => tick((v) => v + 1), 1000)
    const limit = setTimeout(() => {
      if (ref.current?.state === 'recording') ref.current.stop()
    }, 180000)
    return () => {
      clearInterval(timer)
      clearTimeout(limit)
    }
  }, [state])
  async function start() {
    set('busy')
    lock(true)
    fail('')
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const rec = new MediaRecorder(stream)
      ref.current = rec
      const chunks: Blob[] = []
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      rec.onstop = async () => {
        rec.stream.getTracks().forEach((t) => t.stop())
        if (!alive.current) return
        set('busy')
        try {
          if (ref.current === rec) {
            const file = await voiceFile(new Blob(chunks, { type: rec.mimeType }))
            if (alive.current) attach(file)
          }
        } catch {
          fail('Запись не сохранилась. Попробуй ещё раз.')
        } finally {
          ref.current = null
          lock(false)
          set('ready')
        }
      }
      rec.start()
      tick(0)
      set('live')
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      fail('Нет доступа к микрофону. Разреши запись или прикрепи аудиофайл.')
      set('ready')
      lock(false)
    }
  }
  return state === 'live' ? (
    <>
      <button
        type="button"
        aria-label="Отменить запись"
        onClick={() => {
          const recorder = ref.current
          ref.current = null
          recorder?.stop()
        }}
      >
        <Trash2 size={18} />
      </button>
      <span className="record-time">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}
      </span>
      <button type="button" aria-label="Остановить запись" onClick={() => ref.current?.stop()}>
        <Square size={18} fill="currentColor" />
      </button>
    </>
  ) : (
    <button
      aria-label="Записать голосовое"
      title="Записать голосовое"
      disabled={state === 'busy'}
      type="button"
      onClick={start}
    >
      {state === 'busy' ? <LoaderCircle className="animate-spin" /> : <Mic size={20} />}
    </button>
  )
}
