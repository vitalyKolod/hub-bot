'use client'
import { useRef, useState, type PointerEvent } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Check, House, Plus } from 'lucide-react'
import { useAction, useHub } from '@/lib/data'
import { dockLabel, availableShortcuts, shortcuts, type NavItem } from '@/components/menu-items'
import { canOpen, crmOptions, crmShortcuts, type CrmItem } from './crm-items'
import { UserAvatar } from '@/components/user-avatar'
import { SidebarEditor } from './sidebar-editor'
import { useToast } from '@/components/toast'

type Item = NavItem | CrmItem

export function MenuEditor({ crm = false }: { crm?: boolean }) {
  const { me } = useHub()
  const router = useRouter()
  const toast = useToast()
  const options = crm ? crmOptions.filter(allowed) : availableShortcuts(me)
  const parent = crm ? '/admin/admins' : '/profile'
  function allowed(item: Item) {
    return item.length === 3 || canOpen(me, item[0], item[3])
  }
  const home = !crm || me.permissions.includes('overview.view')
  const [items, setItems] = useState<Item[]>(() => crm ? crmShortcuts(me).filter(allowed) : shortcuts(me))
  const save = useAction(() => {
    toast('Меню сохранено')
    router.replace(parent)
  })
  const start = useRef<{ x: number; y: number } | null>(null)
  const moved = useRef(false)
  const [drag, setDrag] = useState<{ item: Item; x: number; y: number; slot: number }>()
  const preview = useRef<HTMLDivElement>(null)

  function toggle(item: Item) {
    if (items.includes(item)) setItems(items.filter(other => other !== item))
    else if (items.length < 3) setItems([...items, item])
    else toast('Убери раздел или перетащи иконку на его место')
  }
  function position(e: PointerEvent) {
    const rect = preview.current!.getBoundingClientRect()
    if (e.clientY < rect.top || e.clientY > rect.bottom) return -1
    const slot = Math.floor((e.clientX - rect.left) / rect.width * (items.length + Number(home) + 1)) - Number(home)
    return slot >= 0 && slot < items.length ? slot : items.length < 3 ? items.length : -1
  }
  function controls(item: Item) {
    return {
      disabled: save.isPending || !allowed(item),
      onClick(e: React.MouseEvent) {
        if (!moved.current || e.detail === 0) toggle(item)
      },
      onPointerDown(e: PointerEvent<HTMLButtonElement>) {
        if (!allowed(item) || !e.isPrimary || e.button !== 0) return
        start.current = { x: e.clientX, y: e.clientY }
        moved.current = false
        e.currentTarget.setPointerCapture(e.pointerId)
      },
      onPointerMove(e: PointerEvent) {
        if (!start.current || !e.isPrimary) return
        if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) < 6 && !moved.current) return
        moved.current = true
        setDrag({ item, x: e.clientX, y: e.clientY, slot: position(e) })
      },
      onPointerCancel() { start.current = null; setDrag(undefined) },
      onPointerUp(e: PointerEvent) {
        if (!start.current || !e.isPrimary) return
        start.current = null
        setDrag(undefined)
        const slot = position(e)
        if (!moved.current || slot < 0) return
        const next = [...items]
        const old = next.indexOf(item)
        if (old >= 0) next.splice(old, 1)
        next.splice(slot, next.length === 3 ? 1 : 0, item)
        setItems(next)
      },
    }
  }
  const FloatingIcon = drag?.item[2]
  if (crm && !me.permissions.length) return <main className="page"><Link href="/">На главную</Link></main>
  return <main className="page menu-editor" data-crm={crm || undefined}>
    <Link href={parent} className="backlink"><ArrowLeft size={17} />{crm ? (me.permissions.includes('admins.view') ? 'Администраторы' : 'Мой доступ в CRM') : 'Профиль'}</Link>
    <SidebarEditor crm={crm} pending={save.isPending} submit={rows =>
      save.mutate({ path: crm ? '/api/admin/sidebar' : '/api/me/sidebar', body: { rows } })} />
    <h1 className="title">Нижнее меню{crm && ' CRM'}</h1>
    <p className="muted">{crm ? 'Выбери до трёх разделов CRM нажатием или перетащи их вниз.' : 'Выбери до трёх разделов. Нажми на иконку или перетащи её на панель внизу.'}</p>
    <div className="choice-grid">
      {options.map(item => {
        const [path, label, Icon] = item
        const selected = items.includes(item)
        return <button key={path} aria-pressed={selected} {...controls(item)}>
          <span><Icon size={25} />{selected && <Check size={14} />}</span>
          {label}
        </button>
      })}
    </div>
    <section className="menu-preview">
      <div className="between"><strong aria-live="polite">Выбрано {items.length} из 3</strong>
        <button disabled={!items.length || save.isPending} onClick={() => setItems([])}>Очистить</button>
      </div>
      <div className="preview-bar" ref={preview}>
        {home && <span><House size={20} />{crm ? 'Главное' : 'Главная'}</span>}
        {items.map((item, index) => {
          const Icon = item[2]
          return <button key={item[0]} {...controls(item)} data-target={drag?.slot === index}
            aria-label={'Убрать ' + item[1]}><Icon size={20} />{dockLabel(item)}</button>
        })}
        {drag?.slot === items.length && <span className="drop-hint"><Plus size={16} />Добавить</span>}
        <span><UserAvatar size="small" />Меню</span>
      </div>
      <button className="accent-button" disabled={save.isPending}
        onClick={() => save.mutate({ path: crm ? '/api/admin/shortcuts' : '/api/me/shortcuts', body: { shortcuts: items.map(([path]) => path) } })}>
        {save.isPending ? 'Сохраняем…' : 'Сохранить меню'}
      </button>
    </section>
    {drag && FloatingIcon && <span className="floating-icon" style={{ left: drag.x, top: drag.y }}><FloatingIcon size={24} /></span>}
  </main>
}
