import { Radio } from 'lucide-react'
import type { SidebarRow } from '@/lib/types'
import { navGroups, type NavItem } from './menu-items'
import type { CrmItem } from './crm-items'

const community = ['community', 'ХАБ Комьюнити', Radio] as const
export type CabinetItem = NavItem | typeof community
export const cabinetGroups = navGroups.map(group => ({
  title: group.title,
  items: 'community' in group ? [...group.items, community] : group.items,
}))

export function visibleCabinetGroups(visible?: boolean) {
  return visible ? cabinetGroups : cabinetGroups.map(group => ({
    ...group, items: group.items.filter(([href]) => href !== '/library'),
  }))
}

type Group<T> = { title: string; items: readonly T[] }
type Entry<T> = { label: string; item: T; hidden?: boolean }

// An empty path denotes a heading. Resolve links and icons only from the built-in menu.
export function sidebarGroups<T extends CabinetItem | CrmItem>(defaults: readonly Group<T>[], saved?: SidebarRow[], includeHidden = false) {
  const groups: { title: string; items: Entry<T>[] }[] = []
  const remaining = new Map<string, T>()
  for (const group of defaults) for (const item of group.items) remaining.set(item[0], item)
  let current = { title: '', items: [] as Entry<T>[] }
  function add(item: T, label: string, hidden?: boolean) {
    remaining.delete(item[0])
    if (hidden && !includeHidden) return
    if (!current.items.length) groups.push(current)
    current.items.push({ item, label, hidden })
  }
  const legacyMenu = saved?.some(row => row.path === '/cart')
  for (const { path, label, hidden } of saved ?? []) {
    if (!path) current = { title: label, items: [] }
    const item = remaining.get(path)
    if (item) add(item, label, hidden)
    if (path === '/news' && !saved?.some(row => row.path === '/forum')) {
      const forum = remaining.get('/forum')
      if (forum) add(forum, forum[1])
    }
    if (legacyMenu && path === '/teams') {
      const subscriptions = remaining.get('/subscriptions')
      if (subscriptions) add(subscriptions, subscriptions[1])
    }
  }
  // Include new sections even when the user saved an older menu.
  for (const group of defaults) {
    current = { title: group.title, items: [] }
    for (const item of group.items) if (remaining.has(item[0])) add(item, item[1])
  }
  return groups
}
