'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowLeft, Check, ChevronDown, ChevronRight, Funnel, Layers, LayoutGrid, Monitor, Tags, X } from 'lucide-react'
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

export function LibraryFilters({ sort, themes, categories, products, qualities, theme, category, product, quality }: {
  sort: ReactNode
  themes: string[]; categories: string[]; products: Record<string,string>; qualities: string[]
  theme: Selection; category: Selection; product: Selection; quality: Selection
}) {
  const names = (values: string[]) => Object.fromEntries(values.map(v => [v,v]))
  const extra: Field[] = [
    { label: 'Категории', icon: <LayoutGrid/>, optionIcon: packCategoryIcon, options: names(categories), value: category[0], change: category[1] },
    { label: 'Качество', icon: <Monitor/>, optionIcon: () => <Monitor/>, options: names(qualities), value: quality[0], change: quality[1] },
  ]
  return <>
    <FilterMenu allLabel="Все темы" searchLabel="Поиск по темам" fields={[{ label: 'Тематика', icon: <Tags/>, optionIcon: packThemeIcon, options: names(themes), value: theme[0], change: theme[1] }]}/>
    <FilterMenu allLabel="Все подписки" searchLabel="Поиск по подпискам" fields={[{ label: 'Подписка', icon: <Layers/>, optionIcon: packProductIcon, options: products, value: product[0], change: product[1] }]}/>
    {sort}
    <FilterMenu fields={extra}/>
  </>
}

function FilterMenu({ fields, allLabel, searchLabel = 'Поиск по фильтрам' }: {
  fields: Field[]; allLabel?: string; searchLabel?: string
}) {
  const [open, setOpen] = useState(false)
  const [section, setSection] = useState('')
  const [query, setQuery] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const active = fields.filter(f => f.value !== 'all')
  const single = fields.length === 1 ? fields[0] : undefined
  const current = single ?? fields.find(f => f.label === section)
  const title = single?.label ?? 'Доп. фильтры'
  const selection = active.map(field => field.options[field.value]).join(' · ')
  const caption = selection || (single && single.label !== 'Тематика' ? allLabel : title)
  const clearExtra = () => active.forEach(field => field.change('all'))
  const term = normalize(query)
  function navigate(label: string) {
    setSection(label)
    setQuery('')
  }
  useEffect(() => {
    if (open) input.current?.focus()
  }, [open, section])

  return (
    <Popover open={open} onOpenChange={next => { setOpen(next); setQuery(''); setSection('') }}>
      <div className="library-filter-slot" data-filter={!single ? 'extra' : single.label === 'Тематика' ? 'theme' : 'product'}>
        <PopoverTrigger className="library-funnel" data-active={!!active.length} title={caption}
          aria-label={!single && selection ? title + ' — ' + selection : undefined}>
          {single ? single.value === 'all' ? single.icon : single.optionIcon(single.value) : <Funnel size={16}/>}
          <span>{caption}</span>
          {single && <ChevronDown size={14}/>}
        </PopoverTrigger>
        {!single && !!active.length && <button className="library-extra-clear" aria-label="Сбросить доп. фильтры"
          title="Сбросить доп. фильтры" onClick={clearExtra}><X size={14}/></button>}
      </div>
      <PopoverContent className="library-filter-menu" align={single ? "start" : "end"} collisionPadding={10} aria-label={title}>
        <Command shouldFilter={false} loop label={searchLabel}>
          <div className="filter-lookup">
            {!single && current && <button aria-label="Назад к фильтрам" onClick={() => navigate('')}><ArrowLeft size={17}/></button>}
            <CommandInput ref={input} value={query} onValueChange={setQuery} placeholder={single ? searchLabel : current?.label ?? searchLabel}/>
          </div>
          <CommandList>
            <CommandEmpty>Нет совпадений</CommandEmpty>
            {single && !term && <CommandItem value="all" onSelect={() => { single.change('all'); setOpen(false) }}>
              {single.icon}{allLabel}{single.value === 'all' && <Check className="filter-check"/>}
            </CommandItem>}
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
                  onSelect={() => { field.change(!single && field.value === id ? 'all' : id); setOpen(false) }}>
                  {field.optionIcon(id)}{label}
                  {field.value === id && <Check className="filter-check"/>}
                </CommandItem>)}
              </CommandGroup>
            })}
          </CommandList>
          {!single && !!active.length && <button className="filter-clear" onClick={() => { clearExtra(); setOpen(false) }}>Сбросить доп. фильтры</button>}
        </Command>
      </PopoverContent>
    </Popover>
  )
}
