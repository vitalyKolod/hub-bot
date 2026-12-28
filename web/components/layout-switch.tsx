import { LayoutGrid, List } from 'lucide-react'
import { useSyncExternalStore } from 'react'

function watchWidth(notify: () => void) {
  const small = window.matchMedia('(max-width: 760px)')
  small.addEventListener('change', notify)
  return () => small.removeEventListener('change', notify)
}

export function useCompactLayout() {
  return useSyncExternalStore(
    watchWidth,
    () => window.innerWidth <= 760,
    () => false,
  )
}

export function LayoutSwitch({
  list,
  change,
  label = 'Вид библиотеки',
}: {
  label?: string
  list: boolean
  change: (value: boolean) => void
}) {
  return (
    <div className="pack-layout" role="group" aria-label={label}>
      <button aria-pressed={list} aria-label="Список" title="Список" onClick={() => change(true)}>
        <List size={18} />
      </button>
      <button aria-pressed={!list} aria-label="Сетка" title="Сетка" onClick={() => change(false)}>
        <LayoutGrid size={17} />
      </button>
    </div>
  )
}
