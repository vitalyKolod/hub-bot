'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, Eye, LoaderCircle, Minus, Plus } from 'lucide-react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Button } from './ui/button'
import { fetchFile, FileButton } from './flow'
import { receiptFile, type ReceiptPayment } from '@/lib/receipt-file'
import { viewableReceipt } from '@/lib/receipt-image'

type Preview =
  { file: File; image: string; pdf?: never } | { file: File; pdf: PDFDocumentProxy; image?: never }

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

function PreviewBody({
  load,
  retry,
}: {
  load: (signal?: AbortSignal) => Promise<File>
  retry: () => void
}) {
  const [preview, setPreview] = useState<Preview>()
  const [original, setOriginal] = useState<File>()
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [zoom, setZoom] = useState(100)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let release: (() => void) | undefined
    async function openReceipt() {
      const source = await load(signal)
      if (signal.aborted) return
      setOriginal(source)
      const file = await viewableReceipt(source)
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
      } else {
        const image = URL.createObjectURL(file)
        release = () => URL.revokeObjectURL(image)
        setPreview({ file, image })
      }
    }
    openReceipt().catch(() => {
      if (!signal.aborted) setError('Не удалось открыть чек.')
    })
    return () => {
      controller.abort()
      release?.()
    }
  }, [load])
  const pages = preview?.pdf?.numPages ?? 1
  return (
    <>
      <div className="receipt-view" key={page}>
        {error ? (
          <p role="alert">
            {error}{' '}
            <Button variant="link" onClick={retry}>Повторить</Button>
          </p>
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
        {!error && original && preview && preview.file !== original && (
          <FileButton label="Оригинал" load={async () => original} />
        )}
        {error && original ? (
          <FileButton label="Скачать оригинал" load={async () => original} />
        ) : preview ? (
          <FileButton label="Скачать чек" load={async () => preview.file} />
        ) : null}
      </div>
    </>
  )
}

export function ReceiptViewer({ payment }: { payment: ReceiptPayment }) {
  const [attempt, retry] = useState(0)
  const load = useCallback(async (signal?: AbortSignal) => {
    const blob = await fetchFile('/api/admin/payments/' + payment.id + '/receipt', undefined, signal)
    return receiptFile(blob, payment)
  }, [payment])
  return <PreviewBody key={payment.id + ':' + attempt} load={load} retry={() => retry(n => n + 1)} />
}

export function ReceiptActions({
  path,
  payment,
  children,
}: {
  path: string
  payment: ReceiptPayment
  children: React.ReactNode
}) {
  const [attempt, setAttempt] = useState(0)
  const load = useCallback(async (signal?: AbortSignal) => {
    const blob = await fetchFile(path, undefined, signal)
    return receiptFile(blob, payment)
  }, [path, payment])

  async function download() {
    const source = await load()
    return viewableReceipt(source).catch(() => source)
  }

  return (
    <>
      <Dialog>
        <DialogTrigger className="secondary-button view-check">
          <Eye size={16} />
          Посмотреть чек
        </DialogTrigger>
        <DialogContent className="receipt-preview" aria-describedby={undefined}>
          <DialogTitle>Чек · {payment.productName}</DialogTitle>
          <PreviewBody key={path + attempt} load={load} retry={() => setAttempt((n) => n + 1)} />
          {children}
        </DialogContent>
      </Dialog>
      <FileButton label="Скачать чек" load={download} />
    </>
  )
}
