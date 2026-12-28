'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Check, ChevronRight, Funnel, Layers, LayoutGrid, Monitor, Tags, X } from 'lucide-react'
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from './ui/command'
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover'
import { packCategoryIcon, packProductIcon, packThemeIcon } from './pack-icons'
import { themeKey } from '@/lib/library-themes'

type Field = {
  label: string
  icon: ReactNode
  optionIcon: (id: string) => ReactNode
  options: Record<string, string>
  value: string
  change: (value: string) => void
}

type Selection = [string, (value: string) => void]

function normalize(text: string) {
  return themeKey(text).replace(/\s/g, '').replace(/к/g, 'k')
}

export function LibraryFilters({ themes, categories, products, qualities, theme, category, product, quality, clear }: {
  themes: string[]; categories: string[]; products: Record<string,string>; qualities: string[]
  theme: Selection; category: Selection; product: Selection; quality: Selection; clear: () => void
}) {
  const [open, setOpen] = useState(false)
  const [section, setSection] = useState('')
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const names = (values: string[]) => Object.fromEntries(values.map(v => [v,v]))
  const fields: Field[] = [
    { label: 'Тематика', icon: <Tags/>, optionIcon: packThemeIcon, options: names(themes), value: theme[0], change: theme[1] },
    { label: 'Категории', icon: <LayoutGrid/>, optionIcon: packCategoryIcon, options: names(categories), value: category[0], change: category[1] },
    { label: 'Подписка', icon: <Layers/>, optionIcon: packProductIcon, options: products, value: product[0], change: product[1] },
    { label: 'Качество', icon: <Monitor/>, optionIcon: () => <Monitor/>, options: names(qualities), value: quality[0], change: quality[1] },
  ]
  const active = fields.filter(f => f.value !== 'all')
  const current = fields.find(f => f.label === section)
  const term = normalize(query)
  function navigate(label: string) {
    setSection(label)
    setQuery('')
  }
  useEffect(() => {
    if (open) input.current?.focus()
  }, [open, section])

  return <>
    <Popover open={open} onOpenChange={next => { setOpen(next); setQuery(''); setSection('') }}>
      <PopoverTrigger className="library-funnel" data-active={!!active.length}>
        <Funnel size={16}/>Фильтры
      </PopoverTrigger>
      <PopoverContent className="library-filter-menu" align="end" collisionPadding={10} aria-label="Фильтры паков">
        <Command shouldFilter={false} loop label="Поиск по фильтрам">
          <div className="filter-lookup">
            {current && <button aria-label="Назад к фильтрам" onClick={() => navigate('')}><ArrowLeft size={17}/></button>}
            <CommandInput ref={input} value={query} onValueChange={setQuery} placeholder={current?.label ?? 'Поиск по фильтрам'}/>
          </div>
          <CommandList>
            <CommandEmpty>Нет совпадений</CommandEmpty>
            {!current && !term ? fields.map(field =>
              <CommandItem key={field.label} value={field.label} onSelect={() => navigate(field.label)}>
                {field.icon}{field.label}
                <span className="filter-current">{field.value !== 'all' && field.options[field.value]}</span>
                <ChevronRight/>
              </CommandItem>
            ) : (current ? [current] : fields).map(field => {
              const matches = Object.entries(field.options).filter(([,label]) => normalize(label).includes(term))
              if (!matches.length) return null
              return <CommandGroup key={field.label} heading={!current ? field.label : undefined}>
                {matches.map(([id,label]) => <CommandItem key={id} value={field.label + ':' + id}
                  onSelect={() => { field.change(field.value === id ? 'all' : id); setOpen(false) }}>
                  {field.optionIcon(id)}{label}
                  {field.value === id && <Check className="filter-check"/>}
                </CommandItem>)}
              </CommandGroup>
            })}
          </CommandList>
          {!!active.length && <button className="filter-clear" onClick={() => { clear(); setOpen(false) }}>Сбросить фильтры</button>}
        </Command>
      </PopoverContent>
    </Popover>
    {active.map(field => <button key={field.label} className="library-applied"
      aria-label={'Убрать фильтр «' + field.options[field.value] + '»'} onClick={() => field.change('all')}>
      {field.optionIcon(field.value)}<span>{field.options[field.value]}</span><X size={14}/>
    </button>)}
  </>
}
