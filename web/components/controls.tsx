'use client'
import { useState, type ReactNode } from 'react'
import { Search, Check, ChevronDown, X, ShieldQuestion } from 'lucide-react'
import { Input } from './ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select'
import { Popover, PopoverTrigger, PopoverContent } from './ui/popover'
import { Command, CommandInput, CommandList, CommandEmpty, CommandItem } from './ui/command'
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
}: {
  value: string
  change: (s: string) => void
  label: string
}) {
  return (
    <div className="searchbox">
      <Search size={18} />
      <Input placeholder={label} aria-label={label} value={value} onChange={(e) => change(e.target.value)} />
      {value && (
        <button aria-label="Очистить поиск" onClick={() => change('')}>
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
export function Choice({ label, value, options, change, icon, required }: Choices) {
  return (
    <Select value={value} onValueChange={change}>
      <SelectTrigger aria-required={required} aria-label={label} className="hub-choice">
        <SelectValue placeholder={label} />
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
  const [open, set] = useState(false)
  return (
    <Popover open={open} onOpenChange={set}>
      <PopoverTrigger aria-label={label} role="combobox" className="team-select">
        {children}
        <span>{options[value]}</span>
        <ChevronDown size={16} />
      </PopoverTrigger>
      <PopoverContent align="end" className="p-0 overflow-hidden rounded-2xl w-[min(90vw,320px)]">
        <Command>
          <CommandInput placeholder="Найти команду" />
          <CommandList>
            <CommandEmpty>Команда не найдена</CommandEmpty>
            {Object.entries(options).map(([id, t]) => (
              <CommandItem
                key={id}
                value={id}
                keywords={[t]}
                onSelect={() => {
                  change(id)
                  set(false)
                }}
              >
                {t}
                {value === id && <Check className="ml-auto text-orange-400" />}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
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
            {description || 'Изменения будут видны в HUB и Telegram.'}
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
