import { useEffect, useRef, useState } from 'react'
import { Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'

function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export function ChatVideo({ src, viewer = false, fail }: { src: string; viewer?: boolean; fail: () => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [full, setFull] = useState(false)
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [buffer, setBuffer] = useState(0)

  useEffect(() => {
    const changed = () => setFull(document.fullscreenElement === ref.current?.parentElement)
    document.addEventListener('fullscreenchange', changed)
    return () => document.removeEventListener('fullscreenchange', changed)
  }, [])

  useEffect(() => {
    const video = ref.current
    if (!playing || !video) return
    let frame: number
    function update() {
      if (!video) return
      setTime(video.currentTime)
      frame = requestAnimationFrame(update)
    }
    frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  function updateBuffer(video: HTMLVideoElement) {
    const ranges = video.buffered
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= video.currentTime && ranges.end(i) >= video.currentTime) {
        setBuffer(ranges.end(i))
        return
      }
    }
    setBuffer(0)
  }

  function toggle() {
    const video = ref.current
    if (!video) return
    if (video.paused) void video.play().catch(() => setPlaying(false))
    else video.pause()
  }

  function fullscreen() {
    const video = ref.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null
    if (full) void document.exitFullscreen()
    else if (document.fullscreenEnabled) void video?.parentElement?.requestFullscreen().catch(() => video.webkitEnterFullscreen?.())
    else video?.webkitEnterFullscreen?.()
  }

  const played = duration ? 100 * time / duration : 0
  const loaded = duration ? 100 * buffer / duration : 0
  const ended = duration > 0 && time >= duration
  return <div className={viewer ? 'chat-video viewer-content' : 'chat-video'}>
    <video ref={ref} playsInline autoPlay={viewer} src={src} onError={fail} onClick={toggle}
      onLoadedMetadata={e => {
        const video = e.currentTarget
        video.parentElement?.style.setProperty('--ratio', String(video.videoWidth / video.videoHeight))
        updateBuffer(video)
      }}
      onDurationChange={e => setDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)}
      onProgress={e => updateBuffer(e.currentTarget)}
      onCanPlay={e => updateBuffer(e.currentTarget)}
      onSeeked={e => updateBuffer(e.currentTarget)}
      onTimeUpdate={e => setTime(e.currentTarget.currentTime)}
      onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
      onVolumeChange={e => setMuted(e.currentTarget.muted)} />
    <div className="video-controls">
      <button type="button" aria-label={playing ? 'Пауза' : ended ? 'Повторить' : 'Воспроизвести'} onClick={toggle}>
        {playing ? <Pause /> : ended ? <RotateCcw /> : <Play />}
      </button>
      <span>{clock(time)} / {clock(duration)}</span>
      <button type="button" aria-label={muted ? 'Включить звук' : 'Выключить звук'}
        onClick={() => { if (ref.current) ref.current.muted = !ref.current.muted }}>
        {muted ? <VolumeX /> : <Volume2 />}
      </button>
      <button type="button" aria-label={full ? 'Выйти из полноэкранного режима' : 'На весь экран'} onClick={fullscreen}>
        {full ? <Minimize /> : <Maximize />}
      </button>
      <input type="range" min={0} max={duration || 1} step="any" value={time} disabled={!duration}
        aria-label="Перемотка видео" aria-valuetext={clock(time) + ' из ' + clock(duration)}
        style={{ backgroundImage: `linear-gradient(to right, var(--accent) ${played}%, #aaa ${played}% ${loaded}%, #484848 ${loaded}%)` }}
        onChange={e => {
          if (ref.current) ref.current.currentTime = e.target.valueAsNumber
          setTime(e.target.valueAsNumber)
        }} />
    </div>
  </div>
}
