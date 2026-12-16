import { Rocket, Users, KeyRound, MonitorPlay, LifeBuoy, Folder } from 'lucide-react'

export function TopicIcon({ title }: { title: string }) {
  const Icon = /начал|старт/i.test(title) ? Rocket : /команд/i.test(title) ? Users
    : /подпис|доступ/i.test(title) ? KeyRound : /presenter|видео/i.test(title) ? MonitorPlay
    : /помощ|поддерж/i.test(title) ? LifeBuoy : Folder
  return <span className="topic-icon"><Icon size={20} /></span>
}
