import { Monitor, Bot } from 'lucide-react'

export function WebVisitIcon({ visited }: { visited: boolean }) {
  return visited
    ? <Monitor className="inline web-visit" size={15} aria-label="Заходил в веб-кабинет"><title>Заходил в веб-кабинет</title></Monitor>
    : <Bot className="inline bot-visit" size={15} aria-label="Вход в веб-кабинет не зафиксирован"><title>Вход в веб-кабинет не зафиксирован</title></Bot>
}
