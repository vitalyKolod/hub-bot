'use client'
import { useState, useEffect, useEffectEvent, type ReactNode } from 'react'
import { Search, X, ShieldQuestion } from 'lucide-react'
import { Input } from './ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
  AlertDialogAction,
  AlertDialogFooter,
  AlertDialogTrigger,
} from './ui/alert-dialog'
export function SearchBox({
  value,
  change,
  label,
  delay = 210,
}: {
  delay?: number
  value: string
  change: (s: string) => void
  label: string
}) {
  const [text, setText] = useState(value)
  const commit = useEffectEvent(change)
  useEffect(() => {
    if (text === value) return
    const timer = setTimeout(() => commit(text), text.trim() ? delay : 0)
    return () => clearTimeout(timer)
  }, [text, value, delay])
  return (
    <div className="searchbox">
      <Search size={18} />
      <Input placeholder={label} aria-label={label} value={text} onChange={(e) => setText(e.target.value)} />
      {text && (
        <button aria-label="Очистить поиск" onClick={() => setText('')}>
          <X size={16} />
        </button>
      )}
    </div>
  )
}
type Choices = {
  required?: boolean
  label: string
  value: string
  change: (s: string) => void
  options: Record<string, string>
  icon?: (id: string) => ReactNode
}
export function Choice({ label, value, options, change, icon, required, trigger }: Choices & { trigger?: ReactNode }) {
  return (
    <Select value={value} onValueChange={change}>
      <SelectTrigger aria-required={required} aria-label={label} className="hub-choice">
        <SelectValue placeholder={label}>{trigger}</SelectValue>
      </SelectTrigger>
      <SelectContent position="popper" sideOffset={5}>
        {Object.entries(options).map(([v, t]) => (
          <SelectItem key={v} value={v}>
            {icon?.(v)}
            {t}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
export function Combo({ value, change, options, label, children }: Choices & { children: ReactNode }) {
  return (
    <Select value={value} onValueChange={change}>
      <SelectTrigger aria-label={label} className="team-select">
        {children}
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end" position="popper" sideOffset={5}>
        {Object.entries(options).map(([id, name]) => (
          <SelectItem key={id} value={id}>{name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
export function Confirm({
  children,
  title,
  run,
  description,
}: {
  description?: string
  children: ReactNode
  title: string
  run: () => void
}) {
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent className="hub-confirm">
        <AlertDialogHeader>
          <AlertDialogTitle>
            <span className="notice-icon">
              <ShieldQuestion />
            </span>
            {title}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {description || 'Изменения будут видны в ХАБ и Telegram.'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Отмена</AlertDialogCancel>
          <AlertDialogAction onClick={run}>Подтвердить</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
