import { ChevronLeft, ChevronRight } from 'lucide-react'

type Props = {
  page: number
  pages: number
  onChange: (page: number) => void
}

export function ListPagination({ page, pages, onChange }: Props) {
  return (
    <div className="actions justify-end">
      <button className="icon-btn" aria-label="Предыдущая страница" disabled={!page}
        onClick={() => onChange(page - 1)}><ChevronLeft size={17} /></button>
      {page + 1} / {pages}
      <button className="icon-btn" aria-label="Следующая страница" disabled={page + 1 >= pages}
        onClick={() => onChange(page + 1)}><ChevronRight size={17} /></button>
    </div>
  )
}
