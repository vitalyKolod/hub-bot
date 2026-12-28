import { AlertCircle, RefreshCw } from 'lucide-react'
import { SectionArt, type ArtKind } from './empty-art'
export function PageTitle({
  eyebrow,
  title,
  description,
}: {
  eyebrow?: string
  title: string
  description?: string
}) {
  return (
    <div className="mb-6">
      {eyebrow && (
        <p className="mb-2 text-xs font-bold uppercase tracking-[.16em] text-[var(--accent)]">{eyebrow}</p>
      )}
      <h1 className="title">{title}</h1>
      {description && <p className="muted mt-2 text-sm leading-6">{description}</p>}
    </div>
  )
}
export function EmptyState({
  art,
  inline,
  title,
  description,
  action,
}: {
  art: ArtKind
  inline?: boolean
  title: string
  description?: string
  action?: React.ReactNode
}) {
  return (
    <div className={`${inline ? '' : 'card px-7 '}empty-panel flex flex-col items-center py-7 text-center`}>
      <SectionArt kind={art}/>
      <h3 className="font-bold">{title}</h3>
      {description && <p className="muted mt-2 max-w-xs text-sm leading-6">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}
export function ErrorState({ retry, message }: { retry: () => void; message?: string }) {
  return (
    <div className="card flex flex-col items-center px-7 py-10 text-center">
      <AlertCircle className="mb-4 text-[var(--accent)]" />
      <h3 className="font-bold">Не удалось загрузить данные</h3>
      <p className="muted mt-2 text-sm">{message || 'Проверьте соединение и попробуйте ещё раз.'}</p>
      <button className="secondary-button mt-5" onClick={retry}>
        <RefreshCw size={16} />
        Повторить
      </button>
    </div>
  )
}
export { PageSkeleton } from './page-skeleton'
