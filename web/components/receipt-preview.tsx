'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eye, LoaderCircle, Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Button } from './ui/button'
import { fetchFile, FileButton } from './flow'

type Preview =
  { file: Blob; image: string; pdf?: never } | { file: Blob; pdf: PDFDocumentProxy; image?: never }

function PdfPage({
  pdf,
  page,
  fail,
}: {
  pdf: PDFDocumentProxy
  page: number
  fail: (message: string) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    let cancelled = false
    let cancel: (() => void) | undefined
    async function draw() {
      const sheet = await pdf.getPage(page)
      if (cancelled) return
      const { width, height } = sheet.getViewport({ scale: 1 })
      const viewport = sheet.getViewport({ scale: Math.min(1900 / width, 3200 / height) })
      canvas.width = viewport.width
      canvas.height = viewport.height
      const task = sheet.render({ canvas, viewport })
      cancel = () => task.cancel()
      await task.promise
    }
    draw().catch(() => {
      if (!cancelled) fail('Не удалось показать страницу PDF')
    })
    return () => {
      cancelled = true
      cancel?.()
    }
  }, [pdf, page, fail])
  return <canvas ref={ref} aria-label={'Страница ' + page} />
}

function PreviewBody({ path }: { path: string }) {
  const [preview, setPreview] = useState<Preview>()
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(100)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let release: (() => void) | undefined
    async function load() {
      const file = await fetchFile(path, undefined, signal)
      if (signal.aborted) return
      if (file.type === 'application/pdf') {
        const [lib, data] = await Promise.all([import('pdfjs-dist'), file.arrayBuffer()])
        if (signal.aborted) return
        lib.GlobalWorkerOptions.workerSrc = new URL(
          'pdfjs-dist/build/pdf.worker.min.mjs',
          import.meta.url,
        ).toString()
        const task = lib.getDocument({ data })
        release = () => {
          void task.destroy()
        }
        const pdf = await task.promise
        if (!signal.aborted) setPreview({ file, pdf })
      } else if (['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        const image = URL.createObjectURL(file)
        release = () => URL.revokeObjectURL(image)
        setPreview({ file, image })
      } else setError('Этот формат можно только скачать')
    }
    load().catch(() => {
      if (!signal.aborted) setError('Не удалось открыть чек. Попробуй скачать файл.')
    })
    return () => {
      controller.abort()
      release?.()
    }
  }, [path])
  const pages = preview?.pdf?.numPages ?? 1
  return (
    <>
      <div className="receipt-view" key={page}>
        {error ? (
          <p role="alert">{error}</p>
        ) : !preview ? (
          <LoaderCircle aria-label="Загрузка чека" className="animate-spin" />
        ) : (
          <div style={{ width: zoom + '%' }}>
            {preview.pdf ? (
              <PdfPage pdf={preview.pdf} page={page} fail={setError} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- private, temporary blob URL
              <img
                src={preview.image}
                alt="Чек об оплате"
                onError={() => setError('Не удалось открыть изображение')}
              />
            )}
          </div>
        )}
      </div>
      <div className="receipt-controls">
        {preview && !error && (
          <>
            {pages > 1 && (
              <div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Предыдущая страница"
                  disabled={page === 1}
                  onClick={() => setPage(page - 1)}
                >
                  <ChevronLeft />
                </Button>
                <span aria-live="polite">
                  {page} / {pages}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Следующая страница"
                  disabled={page === pages}
                  onClick={() => setPage(page + 1)}
                >
                  <ChevronRight />
                </Button>
              </div>
            )}
            <div>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Уменьшить"
                disabled={zoom <= 50}
                onClick={() => setZoom(zoom - 25)}
              >
                <Minus />
              </Button>
              <span>{zoom}%</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Увеличить"
                disabled={zoom >= 250}
                onClick={() => setZoom(zoom + 25)}
              >
                <Plus />
              </Button>
            </div>
          </>
        )}
        <FileButton path={path} label="Скачать чек" file={preview?.file} />
      </div>
    </>
  )
}

export function ReceiptActions({
  path,
  product,
  children,
}: {
  path: string
  product: string
  children: React.ReactNode
}) {
  return (
    <>
      <Dialog>
        <DialogTrigger className="secondary-button view-check">
          <Eye size={16} />
          Посмотреть чек
        </DialogTrigger>
        <DialogContent className="receipt-preview" aria-describedby={undefined}>
          <DialogTitle>Чек · {product}</DialogTitle>
          <PreviewBody key={path} path={path} />
          {children}
        </DialogContent>
      </Dialog>
      <FileButton path={path} label="Скачать чек" />
    </>
  )
}
