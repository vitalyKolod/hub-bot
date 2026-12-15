'use client'
import { useEffect, useRef, useState } from 'react'
import { Mic, Square, Trash2, LoaderCircle, Play, Pause } from 'lucide-react'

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
      <LiveWave recorder={ref} />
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

function duration(value: number) {
  return Math.floor(value / 60) + ':' + String(Math.floor(value % 60)).padStart(2, '0')
}

function LiveWave({ recorder }: { recorder: React.RefObject<MediaRecorder | null> }) {
  const [bars, setBars] = useState<number[]>(() => Array(48).fill(0))
  useEffect(() => {
    const stream = recorder.current?.stream
    if (!stream || !window.AudioContext) return
    const context = new AudioContext()
    const analyser = context.createAnalyser()
    analyser.fftSize = 1024
    context.createMediaStreamSource(stream).connect(analyser)
    void context.resume().catch(() => {})
    const samples = new Float32Array(analyser.fftSize)
    const timer = setInterval(() => {
      analyser.getFloatTimeDomainData(samples)
      let peak = 0
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample))
      setBars(old => [...old.slice(1), Math.min(1, Math.sqrt(peak * 2))])
    }, 65)
    return () => { clearInterval(timer); void context.close() }
  }, [recorder])
  return <Wave bars={bars} progress={1} />
}

function Wave({ bars, progress }: { bars: number[]; progress: number }) {
  return <span aria-hidden className="sound-bars">
    {bars.map((bar, i) => <i key={i} style={{ height: 3 + bar * 25, opacity: i < progress * bars.length ? 1 : .4 }} />)}
  </span>
}

export function VoicePlayer({ src, blob, fail }: { src: string; blob: Blob; fail: () => void }) {
  const audio = useRef<HTMLAudioElement>(null)
  const [bars, setBars] = useState<number[]>(() => Array(48).fill(0))
  const [playing, setPlaying] = useState(false)
  const [length, setLength] = useState(0)
  const [time, setTime] = useState(0)
  useEffect(() => {
    if (!window.OfflineAudioContext || !length || length > 600) return
    let cancelled = false
    async function read() {
      const buffer = await new OfflineAudioContext(1, 1, 12000).decodeAudioData(await blob.arrayBuffer())
      if (cancelled) return
      const samples = buffer.getChannelData(0)
      const peaks = Array.from({ length: 48 }, (_, index) => {
        let peak = 0
        for (let i = Math.floor(index * samples.length / 48); i < (index + 1) * samples.length / 48; i++)
          peak = Math.max(peak, Math.abs(samples[i]))
        return peak
      })
      const max = Math.max(.001, ...peaks)
      setBars(peaks.map(value => Math.sqrt(value / max)))
    }
    void read().catch(() => {}) // Native playback can work even if waveform decoding is unavailable.
    return () => { cancelled = true }
  }, [blob, length])
  return <div className="voice-player">
    <audio ref={audio} src={src} preload="metadata" onError={fail}
      onLoadedMetadata={e => { if (Number.isFinite(e.currentTarget.duration)) setLength(e.currentTarget.duration) }}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
      onEnded={e => { e.currentTarget.currentTime = 0; setPlaying(false) }} />
    <button type="button" aria-label={playing ? 'Пауза' : 'Воспроизвести'} onClick={() => {
      const element = audio.current
      if (element?.paused) void element.play().catch(error => { if (error.name === 'NotSupportedError') fail() })
      else element?.pause()
    }}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
    <div className="voice-seek">
      <Wave bars={bars} progress={length ? time / length : 0} />
      <input type="range" min={0} max={length || 1} value={time} disabled={!length} step="0.05"
        aria-label="Перемотка аудио" onChange={e => {
          if (audio.current) audio.current.currentTime = e.target.valueAsNumber
          setTime(e.target.valueAsNumber)
        }} />
    </div>
    <span>{duration(time || length)}</span>
  </div>
}
