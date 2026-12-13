'use client'
import { useRef, useState, Fragment } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle } from 'lucide-react'
import { Dialog, DialogContent, DialogTitle, DialogTrigger, DialogClose } from './ui/dialog'
import { Textarea } from './ui/textarea'
import { ProductIcon, identify } from './subscription-card'
import { post } from '@/lib/data'
import { authHeader } from '@/lib/telegram'
import { useToast } from './toast'
type Step = {
  token: string
  text: string
  mode: 'text' | 'broadcast' | 'receipt' | 'media' | null
  media?: string
  spoilers?: { offset: number; length: number }[]
  buttons: { text: string; index: number; url?: string }[]
}
export async function encodeFile(file: File) {
  if (file.size > 8 * 1024 * 1024) throw new Error('Максимальный размер файла 8 МБ')
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'))
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(file)
  })
  return { name: file.name, data, mime: file.type }
}
export function FileButton({ path, label, token }: { path: string; label: string; token?: string }) {
  const toast = useToast(),
    [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      const response = await fetch(path, {
        headers: { authorization: authHeader(), 'content-type': 'application/json' },
        method: token ? 'POST' : 'GET',
        body: token ? JSON.stringify({ token }) : undefined,
      })
      if (!response.ok) throw new Error()
      const blob = await response.blob()
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download =
        'HUB.' +
        ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'video/mp4': 'mp4', 'application/pdf': 'pdf' }[
          blob.type
        ] || 'bin')
      a.click()
      window.setTimeout(() => URL.revokeObjectURL(a.href), 30000)
    } catch {
      toast('Не удалось загрузить файл')
    } finally {
      setBusy(false)
    }
  }
  return (
    <button className="secondary-button" disabled={busy} onClick={download}>
      {busy ? 'Загрузка…' : label}
    </button>
  )
}
function Secret({ value }: { value: string }) {
  const [show, setShow] = useState(false)
  return (
    <button className="textlink" onClick={() => setShow(!show)}>
      {show ? value : 'Показать'}
    </button>
  )
}
function clean(text: string) {
  return text
    .replace(
      /Чтобы вернуться в меню команд - нажмите \/team_list/g,
      'Статус проверки появится в разделе «Платежи».',
    )
    .replace(/[━─]{3,}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^[\p{Extended_Pictographic}\uFE0F ]+/gu, '')
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/┗ /g, '')
}
function StepText({ step }: { step: Step }) {
  let pos = 0
  return (
    <div className="whitespace-pre-wrap leading-7">
      {step.spoilers?.map(({ offset, length }) => {
        const before = step.text.slice(pos, offset)
        pos = offset + length
        return (
          <Fragment key={offset}>
            {clean(before)}
            <Secret value={step.text.slice(offset, pos)} />
          </Fragment>
        )
      })}
      {clean(step.text.slice(pos))}
    </div>
  )
}
type Props = { label: string; entry: string; teamId?: string; product?: string; secondary?: boolean }
export function FlowButton({ label, entry, teamId, product, secondary }: Props) {
  const ref = useRef<HTMLDivElement>(null),
    client = useQueryClient()
  const [step, setStep] = useState<Step>()
  const action = useMutation({
    mutationFn: async ({ data, files = [] }: { data: Record<string, unknown>; files?: File[] }) => {
      if (files.reduce((sum, file) => sum + file.size, 0) > 8 * 1024 * 1024)
        throw new Error('Общий размер файлов до 8 МБ')
      const file = files[0]
      return post<Step>('/api/workflow', {
        ...data,
        ...(file && step?.mode === 'broadcast'
          ? { files: await Promise.all(files.map(encodeFile)) }
          : file
            ? { file: await encodeFile(file), video: file.type.startsWith('video/') }
            : {}),
      })
    },
    onSuccess: (result) => {
      setStep(result)
      ref.current?.scrollTo(0, 0)
      void client.invalidateQueries()
    },
  })
  function start() {
    setStep(undefined)

    action.mutate({ data: { entry, teamId, product } })
  }
  const mode = step?.mode
  return (
    <Dialog>
      <DialogTrigger
        className={secondary ? 'secondary-button' : 'accent-button'}
        onClick={start}
        disabled={action.isPending}
      >
        {label}
      </DialogTrigger>
      <DialogContent
        ref={ref}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          ref.current?.focus()
        }}
        className="workflow"
        aria-describedby={undefined}
      >
        <div className="stack">
          <DialogTitle className="pr-8 flex items-center gap-2">
            {(product || identify(label)) && <ProductIcon id={product || identify(label)!} />}
            {label}
            {action.isPending && <LoaderCircle className="animate-spin" size={18} />}
          </DialogTitle>
          {action.error && (
            <p role="alert" className="text-orange-300">
              {action.error.message}
            </p>
          )}
          {step && (
            <div key={step.token} className="stack">
              {mode === 'receipt' ? (
                <p>Приложи чек об оплате. Копия файла появится в личном чате с ботом.</p>
              ) : (
                <StepText step={step} />
              )}
              {step.media && (
                <FileButton
                  path="/api/workflow/media"
                  token={step.token}
                  label={step.media === 'video' ? 'Скачать видео' : 'Скачать изображение'}
                />
              )}
              {mode && (
                <form
                  className="stack"
                  onSubmit={(e) => {
                    e.preventDefault()
                    const form = new FormData(e.currentTarget)
                    const files = form
                      .getAll('file')
                      .filter((file): file is File => file instanceof File && file.size > 0)
                    action.mutate({
                      data: { token: step.token, text: form.get('text') },
                      files,
                    })
                  }}
                >
                  {(mode === 'text' || mode === 'broadcast') && (
                    <Textarea
                      aria-label="Ответ"
                      placeholder={
                        mode === 'broadcast' ? 'Текст сообщения или подпись к файлу' : 'Введи ответ'
                      }
                      name="text"
                      required={mode === 'text'}
                      maxLength={4000}
                    />
                  )}
                  {mode !== 'text' && (
                    <label className="field">
                      <span>
                        {mode === 'broadcast'
                          ? 'Документ или до 10 фото и видео MP4 · всего 8 МБ · копия в Telegram'
                          : 'Файл до 8 МБ · копия в Telegram'}
                      </span>
                      <input
                        type="file"
                        multiple={mode === 'broadcast'}
                        accept={
                          mode === 'receipt'
                            ? 'image/*,application/pdf'
                            : mode === 'broadcast'
                              ? undefined
                              : 'image/*,video/mp4'
                        }
                        name="file"
                        required={mode !== 'broadcast'}
                      />
                    </label>
                  )}
                  <button className="accent-button" disabled={action.isPending}>
                    {mode === 'receipt' ? 'Отправить чек' : 'Продолжить'}
                  </button>
                </form>
              )}
              <div className="flow-options">
                {step.buttons.map((b) =>
                  b.url ? (
                    <a
                      className="secondary-button"
                      key={b.index}
                      href={b.url}
                      target={b.url.startsWith('/') ? '_self' : '_blank'}
                      rel="noreferrer"
                    >
                      {identify(b.text) && <ProductIcon id={identify(b.text)!} />}
                      {clean(b.text)}
                    </a>
                  ) : (
                    <button
                      className="secondary-button"
                      disabled={action.isPending}
                      key={b.index}
                      onClick={() => action.mutate({ data: { token: step.token, action: b.index } })}
                    >
                      {identify(b.text) && <ProductIcon id={identify(b.text)!} />}
                      {clean(b.text)}
                    </button>
                  ),
                )}
              </div>
              {!step.buttons.length && !mode && (
                <DialogClose className="secondary-button">Готово</DialogClose>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
