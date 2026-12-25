import { useState } from 'react'
import { Eye, EyeOff, GripVertical, Plus, Trash2 } from 'lucide-react'
import { MotionConfig, Reorder, useDragControls } from 'motion/react'
import { useHub } from '@/lib/data'
import type { SidebarRow, User } from '@/lib/types'
import { visibleCrmGroups, type CrmItem } from './crm-items'
import { visibleCabinetGroups, sidebarGroups, type CabinetItem } from './sidebar'
import { Input } from './ui/input'

type Row = SidebarRow & { id: string; Icon?: (CabinetItem | CrmItem)[2] }

function initialRows(me: User, crm: boolean): Row[] {
  const groups = crm ? sidebarGroups<CrmItem>(visibleCrmGroups(me), me.crmSidebar, true)
    : sidebarGroups<CabinetItem>(visibleCabinetGroups(me.libraryVisible), me.sidebar, true)
  return groups.flatMap(({ title, items }, index) => [
    ...(title ? [{ id: 'group-' + index, path: '', label: title }] : []),
    ...items.map(({ item, label, hidden }) => ({ hidden, id: item[0], path: item[0], label, Icon: item[2] })),
  ])
}

function EditorRow({ row, move, rename, toggle, remove, pending }: {
  row: Row; toggle: () => void; move: (delta: number) => void; rename: (name: string) => void; remove: () => void; pending: boolean
}) {
  const controls = useDragControls()
  const { Icon, label } = row
  const visibility = (row.hidden ? 'Показать раздел «' : 'Скрыть раздел «') + label + '»'
  return <Reorder.Item value={row} dragListener={false} dragControls={controls}
    className="sidebar-row" data-hidden={row.hidden || undefined} data-heading={!row.path || undefined} whileDrag={{ backgroundColor: '#343434' }}>
    <button type="button" className="sidebar-grip" aria-label={'Переместить ' + label}
      title="Перетащи или используй стрелки вверх и вниз"
      onPointerDown={event => { if (!pending) controls.start(event) }}
      onKeyDown={event => {
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
        event.preventDefault()
        move(event.key === 'ArrowUp' ? -1 : 1)
      }}><GripVertical size={18} /></button>
    {Icon && <Icon size={18} />}
    <Input aria-label={Icon ? 'Название раздела' : 'Подзаголовок'} value={label}
      required pattern=".*\S.*" maxLength={40} onChange={event => rename(event.target.value)} />
    {Icon ? <button type="button" aria-label={visibility} title={visibility} onClick={toggle}>
      {row.hidden ? <EyeOff size={17} /> : <Eye size={17} />}
    </button> : <button type="button" aria-label={'Удалить подзаголовок ' + label} onClick={remove}>
      <Trash2 size={16} />
    </button>}
  </Reorder.Item>
}

export function SidebarEditor({ crm, pending, submit }: {
  crm: boolean; pending: boolean; submit: (rows: SidebarRow[]) => void
}) {
  const { me } = useHub()
  const [rows, setRows] = useState(() => initialRows(me, crm))
  const invalid = rows.some((row, i) => !row.path && !rows[i + 1]?.path)
  const insertion = rows.findLastIndex((row, i) => row.path && (i === 0 || rows[i - 1].path))
  function addHeading() {
    const id = crypto.randomUUID()
    const next = [...rows]
    next.splice(insertion, 0, { id, path: '', label: 'Новая группа' })
    setRows(next)
    requestAnimationFrame(() => {
      const field = document.querySelectorAll<HTMLInputElement>('.sidebar-row input')[insertion]
      field?.focus()
      field?.select()
    })
  }
  return <form className="sidebar-editor" onSubmit={event => {
    event.preventDefault()
    if (!invalid && !pending) submit(rows.map(({ path, label, hidden }) => ({ path, label, ...(hidden && { hidden: true }) })))
  }}>
    <h1 className="title">Боковое меню{crm && ' CRM'}</h1>
    <p className="muted">Перетаскивай строки за точки. Чтобы изменить название, нажми на него. Нажми на глаз, чтобы скрыть или вернуть раздел в боковом меню и полном меню телефона.</p>
    <fieldset disabled={pending}>
      <MotionConfig reducedMotion="user">
        <Reorder.Group axis="y" values={rows} onReorder={setRows}>
          {rows.map((row, i) => <EditorRow key={row.id} row={row} pending={pending}
            move={delta => {
              if (!rows[i + delta]) return
              const next = [...rows]
              next.splice(i, 1)
              next.splice(i + delta, 0, row)
              setRows(next)
            }}
            toggle={() => setRows(rows.map(item => item === row ? { ...row, hidden: !row.hidden } : item))}
            rename={label => setRows(rows.map(item => item === row ? { ...row, label } : item))}
            remove={() => setRows(rows.filter(item => item !== row))} />)}
        </Reorder.Group>
      </MotionConfig>
      <div className="sidebar-actions">
        {invalid && <p role="alert">Под каждым подзаголовком нужен хотя бы один раздел.</p>}
        <button type="button" className="secondary-button" onClick={addHeading} disabled={insertion < 0}>
          <Plus size={16} />Добавить подзаголовок
        </button>
        <button className="accent-button" disabled={invalid}>{pending ? 'Сохраняем…' : 'Сохранить меню'}</button>
      </div>
    </fieldset>
  </form>
}
