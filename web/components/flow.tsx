'use client'
import { useRef, useState, Fragment, useLayoutEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  BookOpen,
  CircleCheck,
  Download,
  FileUp,
  LoaderCircle,
  Megaphone,
  PanelsTopLeft,
  Users,
  Wallet,
} from 'lucide-react'
import { Checkout, type Order, type Option } from './checkout'
import { Progress } from './ui/progress'
import { Button } from './ui/button'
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
  buttons: Option[]
  order?: Order
  pagination?: { page: number; total: number }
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
export async function fetchFile(path: string, token?: string, signal?: AbortSignal) {
  const response = await fetch(path, {
    headers: { authorization: authHeader(), 'content-type': 'application/json' },
    method: token ? 'POST' : 'GET',
    body: token ? JSON.stringify({ token }) : undefined,
    signal,
    cache: 'no-store',
  })
  if (!response.ok) throw new Error('Не удалось загрузить файл')
  return response.blob()
}
export function FileButton({
  path,
  label,
  token,
  file,
}: {
  path: string
  label: string
  token?: string
  file?: Blob
}) {
  const toast = useToast(),
    [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      const blob = file ?? (await fetchFile(path, token))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download =
        'HUB.' +
        ({
          'image/jpeg': 'jpg',
          'image/png': 'png',
          'image/webp': 'webp',
          'video/mp4': 'mp4',
          'application/pdf': 'pdf',
        }[blob.type] || 'bin')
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
      <Download size={16} /> {busy ? 'Загрузка…' : label}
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
    <div className="flow-copy whitespace-pre-wrap">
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
type Props = {
  label: string
  entry: string
  teamId?: string
  product?: string
  secondary?: boolean
  disabled?: boolean
}
export function FlowButton({ label, entry, teamId, product, secondary, disabled }: Props) {
  const ref = useRef<HTMLDivElement>(null),
    client = useQueryClient()
  const [step, setStep] = useState<Step>()
  const previousHeight = useRef(0)
  useLayoutEffect(() => {
    const dialog = ref.current
    const from = previousHeight.current
    previousHeight.current = 0
    if (!dialog || !from || !step?.order || window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      return
    const to = dialog.offsetHeight
    if (from === to) return
    const animation = dialog.animate(
      [
        { height: from + 'px', overflow: 'hidden' },
        { height: to + 'px', overflow: 'hidden' },
      ],
      { duration: 200, easing: 'ease-out' },
    )
    return () => animation.cancel()
  }, [step])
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
      if (step?.order && result.order) previousHeight.current = ref.current?.offsetHeight || 0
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
  const back = step?.buttons.find(
    (b) =>
      !b.url &&
      /^(?:назад|вернуться|предыдущая)$/i.test(
        clean(b.text)
          .replace(/^[‹←]\s*/, '')
          .trim(),
      ),
  )
  const choose = (button: Option) => action.mutate({ data: { token: step?.token, action: button.index } })
  const Icon =
    entry === 'broadcast'
      ? Megaphone
      : ['teams', 'teamCard', 'users', 'userCard', 'admins'].includes(entry)
        ? Users
        : entry === 'about_payment'
          ? Wallet
          : ['faq_hub', 'legal', 'tutorials'].includes(entry)
            ? BookOpen
            : PanelsTopLeft
  const id = product || identify(label)
  return (
    <Dialog>
      <DialogTrigger
        className={secondary ? 'secondary-button' : 'accent-button'}
        onClick={start}
        disabled={disabled || action.isPending}
      >
        {label}
      </DialogTrigger>
      <DialogContent
        ref={ref}
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          ref.current?.focus()
        }}
        className={
          step?.order
            ? 'workflow checkout'
            : !step && action.isPending && ['pay', 'checkout', 'add_volunteer'].includes(entry)
              ? 'workflow loading-order'
              : 'workflow'
        }
        aria-describedby={undefined}
      >
        {step?.order ? (
          <Checkout
            order={step.order}
            buttons={step.buttons}
            teamId={teamId}
            busy={action.isPending}
            error={action.error?.message}
            choose={choose}
            upload={(file) => action.mutate({ data: { token: step.token }, files: [file] })}
          />
        ) : (
          <div className="stack">
            <div className="flow-header">
              {back && (
                <Button
                  variant="ghost"
                  className="flow-back"
                  disabled={action.isPending}
                  onClick={() => choose(back)}
                >
                  <ArrowLeft />
                  Назад
                </Button>
              )}
              <DialogTitle>
                {id ? (
                  <ProductIcon id={id} />
                ) : (
                  <span className="notice-icon">
                    <Icon />
                  </span>
                )}
                {label}
                {action.isPending && <LoaderCircle className="animate-spin" size={18} />}
              </DialogTitle>
            </div>
            {step?.pagination && (
              <div className="guide-progress">
                <small>
                  Шаг {step.pagination.page} из {step.pagination.total}
                </small>
                <Progress
                  aria-label="Страницы инструкции"
                  value={(100 * step.pagination.page) / step.pagination.total}
                />
              </div>
            )}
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
                      <label className="field flow-file">
                        <FileUp size={20} />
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
                  {step.buttons
                    .filter((b) => b !== back)
                    .map((b) =>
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
                          onClick={() => choose(b)}
                        >
                          {identify(b.text) && <ProductIcon id={identify(b.text)!} />}
                          {clean(b.text)}
                        </button>
                      ),
                    )}
                </div>
                {!step.buttons.length && !mode && (
                  <DialogClose asChild>
                    <Button className="accent-button">
                      <CircleCheck />
                      Готово
                    </Button>
                  </DialogClose>
                )}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
