import { Textarea } from './ui/textarea'

export type Chapter = { seconds: number; title: string }

export function stamp(seconds: number) {
  const pad = (n: number) => String(n).padStart(2, '0')
  const minutes = Math.floor(seconds / 60)
  return (minutes >= 60 ? Math.floor(minutes / 60) + ':' + pad(minutes % 60) : minutes) + ':' + pad(seconds % 60)
}

export function Timecodes({ chapters = [] }: { chapters?: Chapter[] }) {
  return <label>Таймкоды
    <Textarea name="timecodes" maxLength={7000} rows={4} placeholder={'0:00 Введение\n1:25 Настройка программы'}
      defaultValue={chapters.map(c => stamp(c.seconds) + ' ' + c.title).join('\n')} />
    <small>Каждая глава с новой строки. Время и название через пробел.</small>
  </label>
}
