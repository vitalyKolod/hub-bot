import { useRef, useState, type ReactNode } from 'react'
import { GripVertical } from 'lucide-react'
import { MotionConfig, Reorder, useDragControls } from 'motion/react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { post } from '@/lib/data'
import { useToast } from './toast'

type Item = { id: string; title: string }

function SortRow({ item, locked, finish, move, children }: {
  item: Item
  locked: boolean
  finish: () => void
  move: (step: number) => void
  children: (handle: ReactNode) => ReactNode
}) {
  const controls = useDragControls()
  return <Reorder.Item value={item.id} dragControls={controls} dragListener={false}
    className="lesson-sort-row" onDragEnd={finish} whileDrag={{ zIndex: 2, opacity: 0.94 }}>
    {children(<button className="lesson-grip" type="button" disabled={locked}
      aria-label={'Переместить «' + item.title + '»'} title="Перетащи или используй клавиши ↑ и ↓"
      onPointerDown={event => { if (!locked && event.isPrimary && event.button === 0) controls.start(event) }}
      onKeyDown={event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        if (!event.repeat) move(event.key === 'ArrowUp' ? -1 : 1)
      }}><GripVertical size={19}/></button>)}
  </Reorder.Item>
}

export function LessonOrder<T extends Item>({ items, topicId, editable, children }: {
  items: T[]
  topicId?: string
  editable: boolean
  children: (item: T, handle: ReactNode) => ReactNode
}) {
  const [draft, setDraft] = useState<string[]>()
  const latest = useRef<string[] | null>(null)
  const client = useQueryClient()
  const toast = useToast()
  const previous = items.map(item => item.id)
  const save = useMutation({
    mutationFn: (ids: string[]) => post('/api/admin/tutorials/change', {
      action: 'reorder', kind: topicId ? 'lesson' : 'topic', topicId, previous, ids,
    }),
    onError: error => toast(error.message),
    onSettled: async () => {
      await Promise.all(['/api/admin/tutorials','/api/tutorials'].map(path =>
        client.invalidateQueries({queryKey: [path]})))
      setDraft(undefined)
    },
  })
  function finish() {
    const ids = latest.current
    latest.current = null
    if (!ids || ids.every((id,i) => id === previous[i])) setDraft(undefined)
    else save.mutate(ids)
  }
  const lookup = new Map(items.map(item => [item.id,item]))
  const ids = draft && draft.length === items.length && draft.every(id => lookup.has(id)) ? draft : previous
  return <MotionConfig reducedMotion="user">
    <Reorder.Group axis="y" values={ids} className={topicId ? 'sorted-lessons' : 'sorted-topics'}
      aria-busy={save.isPending} onReorder={next => { latest.current = next; setDraft(next) }}>
      {ids.map((id,i) => {
        const item = lookup.get(id)!
        return <SortRow key={id} item={item} locked={!editable || items.length < 2 || save.isPending}
          finish={finish} move={step => {
            if (!ids[i+step]) return
            const next = [...ids]
            next.splice(i,1)
            next.splice(i+step,0,id)
            latest.current = next
            setDraft(next)
            finish()
          }}>{handle => children(item, editable ? handle : null)}</SortRow>
      })}
    </Reorder.Group>
  </MotionConfig>
}
