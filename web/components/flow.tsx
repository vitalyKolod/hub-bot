'use client'
import { UserAvatar } from './user-avatar'
import { useEffect, useRef, useState, Fragment, useLayoutEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Copy,
  MapPin,
  Church,
  UserPlus,
  UserMinus,
  Trash2,
  Plus,
  Pencil,
  ExternalLink,
  PlayCircle,
  CircleHelp,
  FileText,
  Monitor,
  UserRound,
  ShieldCheck,
  ChevronRight,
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
import { Input } from './ui/input'
import { Confirm } from './controls'
import { Textarea } from './ui/textarea'
import { ProductIcon, identify } from './subscription-card'
import { post, useHub } from '@/lib/data'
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
export function FileButton(
  props: { label: string } & ({ path: string; token?: string } | { load: () => Promise<File> }),
) {
  const toast = useToast(),
    [busy, setBusy] = useState(false)
  async function download() {
    setBusy(true)
    try {
      const blob = 'load' in props ? await props.load() : await fetchFile(props.path, props.token)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(blob)
      a.download = blob instanceof File
        ? blob.name
        : 'ХАБ.' +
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
      <Download size={16} /> {busy ? 'Загрузка…' : props.label}
    </button>
  )
}
export function CopyId({ value }: { value: string }) {
  const toast = useToast()
  return (
    <button
      className="copy-id"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          toast('Telegram ID скопирован')
        } catch {
          toast('Не удалось скопировать ID')
        }
      }}
    >
      ID {value}
      <Copy size={15} />
    </button>
  )
}
function VideoLesson({ token }: { token: string }) {
  const [src, setSrc] = useState('')
  const [failed, fail] = useState(false)
  useEffect(() => {
    let url = ''
    const controller = new AbortController()
    fetchFile('/api/workflow/media', token, controller.signal)
      .then((file) => {
        if (controller.signal.aborted) return
        url = URL.createObjectURL(file)
        setSrc(url)
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true)
      })
    return () => {
      controller.abort()
      if (url) URL.revokeObjectURL(url)
    }
  }, [token])
  if (failed)
    return (
      <div className="stack">
        <p role="alert">Видео не удалось воспроизвести.</p>
        <FileButton path="/api/workflow/media" token={token} label="Скачать видео" />
      </div>
    )
  return src ? (
    <video className="lesson-video" src={src} controls playsInline onError={() => fail(true)} />
  ) : (
    <div role="status" className="skeleton h-32 grid place-items-center">
      Загрузка видео…
    </div>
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
// The bot renders MarkdownV2. Only replace a complete profile, leaving other steps and spoilers intact.
function profileFields(step?: Step) {
  if (!step || step.spoilers?.length) return
  const lines = clean(step.text)
    .replace(/\\([_.*!()[\]{}#+=|>~-])/g, '$1')
    .split('\n')
  const id = lines[1]?.match(/^ID: `?(\d+)`?$/)?.[1]
  if (
    !id ||
    !lines[2]?.startsWith('Username: ') ||
    !lines[3]?.startsWith('Город: ') ||
    !lines[4]?.startsWith('Церковь: ') ||
    !lines[5]?.startsWith('Регистрация: ') ||
    lines[7] !== 'Команды:'
  )
    return
  return {
    id,
    name: lines[0],
    username: lines[2].slice(10),
    city: lines[3].slice(7),
    church: lines[4].slice(9),
    registered: lines[5].endsWith(': done'),
    teams: lines.slice(8).join('\n'),
  }
}
function ProfileDetails({ data }: { data: NonNullable<ReturnType<typeof profileFields>> }) {
  return (
    <section className="person-summary">
      <div className="person-heading">
        <UserAvatar id={Number(data.id)} name={data.name} />
        <strong>{data.name}</strong>
        <CopyId value={data.id} />
      </div>
      <dl>
        <dt>Telegram</dt><dd>{data.username === '—' ? '—' : '@' + data.username.replace(/^@/, '')}</dd>
        <dt>Город</dt><dd>{data.city}</dd>
        <dt>Церковь</dt><dd>{data.church}</dd>
        <dt>Регистрация</dt><dd>{data.registered ? 'Завершена' : 'Не завершена'}</dd>
        <dt>Команды</dt><dd>{data.teams === '—' ? 'Нет команд' : data.teams.replace(/^• /gm, '')}</dd>
      </dl>
    </section>
  )
}
function ActionIcon({ text, profile }: { text: string; profile: boolean }) {
  const product = identify(text)
  if (product) return <ProductIcon id={product} />
  if (!profile) return null
  const marks: Record<string, typeof Users> = {
    ФИО: Pencil,
    Город: MapPin,
    Церковь: Church,
    'Добавить в команду': UserPlus,
    'Убрать из команды': UserMinus,
    'Создать команду': Plus,
    'Удалить юзера': Trash2,
    '‹ К списку': ArrowLeft,
  }
  const label = clean(text)
  const Icon = Object.hasOwn(marks, label) ? marks[label] : Users
  return <Icon size={16} />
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
function AccessOption({
  option,
  step,
  pending,
  run,
}: {
  option: Option
  step: Step
  pending: boolean
  run: () => void
}) {
  const { me } = useHub()
  const label = clean(option.text)
  const [role, ...person] = label.split(' · ')
  const toggle = step.text.includes('Права администратора:') && /^[✅❌]/u.test(option.text)
  const revoke = label === 'Отключить доступ'
  const roleChange = step.text.includes('ИЗМЕНЕНИЕ РОЛИ') && !option.text.startsWith('←')
  const button = (
    <button
      className={
        revoke
          ? 'secondary-button decline'
          : label === 'Добавить' || label === 'Подтвердить'
            ? 'accent-button'
            : 'secondary-button'
      }
      disabled={pending || (toggle && !me.permissions.includes('admins.manage'))}
      role={toggle ? 'switch' : undefined}
      aria-checked={toggle ? option.text.startsWith('✅') : undefined}
      onClick={revoke || roleChange ? undefined : run}
    >
      {step.text.includes('Администраторы') && person.length > 0 ? (
        <>
          <ShieldCheck size={18} />
          <span>{person.join(' · ')}<small>{role}</small></span>
          <ChevronRight className="ml-auto" size={16} />
        </>
      ) : label}
    </button>
  )
  if (revoke || roleChange)
    return (
      <Confirm
        title={revoke ? 'Отключить доступ к CRM?' : 'Назначить роль «' + label + '»?'}
        description={
          revoke
            ? 'Пользователь потеряет доступ к администрированию в ХАБ и Telegram.'
            : 'При смене роли индивидуальные права сбросятся. Изменения применятся в ХАБ и Telegram.'
        }
        run={run}
      >
        {button}
      </Confirm>
    )
  return button
}
type Props = {
  inline?: boolean
  trigger?: React.ReactElement
  label: string
  entry: string
  teamId?: string
  product?: string
  secondary?: boolean
  disabled?: boolean
}
export function FlowButton({ label, entry, teamId, product, secondary, disabled, trigger, inline = false }: Props) {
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
    onSuccess: (result, { data }) => {
      if (step?.order && result.order) previousHeight.current = ref.current?.offsetHeight || 0
      setStep(result)
      ref.current?.scrollTo(0, 0)
      if (!data.entry) void client.invalidateQueries()
    },
  })
  const { mutate } = action
  const started = useRef(false)
  useEffect(() => {
    if (!inline || started.current) return
    started.current = true
    mutate({ data: { entry } })
  }, [inline, entry, mutate])
  function start() {
    setStep(undefined)
    action.mutate({ data: { entry, teamId, product } })
  }
  const profile = entry === 'userCard' || entry === 'users' ? profileFields(step) : undefined
  const access = entry === 'admins'
  const permissionGroup =
    access &&
    step?.text.includes('Права администратора:') &&
    step.buttons.some((b) => /^[✅❌]/u.test(b.text))
  const rootAccess = access && step && clean(step.text).trim() === 'Администраторы'
  const mode = step?.mode
  const back = step?.buttons.find(
    (b) =>
      !b.url &&
      ((access && b.text.startsWith('←')) ||
        (inline && /^[‹←]\s*(?:Подписки|К подписке|К потокам|К заявкам|К урокам)$/i.test(b.text)) ||
        /^(?:назад|вернуться|предыдущая)$/i.test(
          clean(b.text)
            .replace(/^[‹←]\s*/, '')
            .trim(),
        )),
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
  const Mark = (
    {
      tutorials: PlayCircle,
      faq_hub: CircleHelp,
      about_payment: Wallet,
      legal: FileText,
      team_propresenter: Monitor,
      userCard: UserRound,
      teamCard: Users,
    } as Record<string, typeof Wallet>
  )[entry]
  const id = product || identify(label)
  const content = step?.order ? (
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
            {(!inline || (back && !rootAccess)) && <div className="flow-header">
              {back && !rootAccess && (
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
              {!inline && <DialogTitle>
                {id ? (
                  <ProductIcon id={id} />
                ) : (
                  <span className="notice-icon">
                    <Icon />
                  </span>
                )}
                {label}
                {action.isPending && <LoaderCircle className="animate-spin" size={18} />}
              </DialogTitle>}
            </div>}
            {inline && action.isPending && !step && <p role="status" className="muted">Загрузка…</p>}
            {inline && action.isError && <button className="secondary-button" onClick={start}>Открыть раздел заново</button>}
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
                {rootAccess ? (
                  <p className="muted text-sm">Выбери администратора, чтобы посмотреть его права.</p>
                ) : permissionGroup ? (
                  <strong>{clean(step.text.split('\n')[0])}</strong>
                ) : profile ? (
                  <ProfileDetails data={profile} />
                ) : inline && clean(step.text).trim() === label ? null : mode === 'receipt' ? (
                  <p>Приложи чек об оплате. Копия файла появится в личном чате с ботом.</p>
                ) : (
                  <StepText step={step} />
                )}
                {step.media === 'video' ? (
                  <VideoLesson key={step.token} token={step.token} />
                ) : (
                  step.media && (
                    <FileButton path="/api/workflow/media" token={step.token} label="Скачать изображение" />
                  )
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
                    {mode === 'text' && access ? (
                      <Input
                        inputMode="numeric"
                        name="text"
                        aria-label="Telegram ID"
                        placeholder="Telegram ID"
                        pattern="[1-9][0-9]{0,14}"
                        required
                      />
                    ) : (
                      (mode === 'text' || mode === 'broadcast') && (
                        <Textarea
                          aria-label="Ответ"
                          placeholder={
                            mode === 'broadcast' ? 'Текст сообщения или подпись к файлу' : 'Введи ответ'
                          }
                          name="text"
                          required={mode === 'text'}
                          maxLength={4000}
                        />
                      )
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
                {profile && <strong className="text-sm">Действия</strong>}
                <div
                  className="flow-options"
                  data-admin-list={rootAccess || undefined}
                  data-access={access || undefined}
                  data-profile={profile ? true : undefined}
                >
                  {step.buttons
                    .filter((b) => b !== back && !(inline && /^(?:‹|←)?\s*(?:меню|к управлению)$/i.test(clean(b.text))))
                    .map((b) =>
                      access && !b.url ? (
                        <AccessOption
                          key={b.index}
                          option={b}
                          step={step}
                          pending={action.isPending}
                          run={() => choose(b)}
                        />
                      ) : b.url ? (
                        <a
                          className="secondary-button"
                          key={b.index}
                          href={b.url}
                          target={b.url.startsWith('/') ? '_self' : '_blank'}
                          rel="noreferrer"
                        >
                          {identify(b.text) && <ProductIcon id={identify(b.text)!} />}
                          {clean(b.text)} <ExternalLink size={15} />
                        </a>
                      ) : (
                        <button
                          className={
                            profile && clean(b.text) === 'Удалить юзера'
                              ? 'secondary-button decline'
                              : 'secondary-button'
                          }
                          disabled={action.isPending}
                          key={b.index}
                          onClick={() => choose(b)}
                        >
                          <ActionIcon text={b.text} profile={!!profile} />
                          {profile && ['ФИО', 'Город', 'Церковь'].includes(clean(b.text))
                            ? 'Изменить ' + (clean(b.text) === 'ФИО' ? 'ФИО' : clean(b.text).toLowerCase())
                            : profile && clean(b.text) === 'Удалить юзера'
                            ? 'Удалить пользователя'
                            : clean(b.text)}
                          {inline && !/^[‹←]/.test(b.text) && <ChevronRight size={16} className="ml-auto shrink-0" />}
                        </button>
                      ),
                    )}
                </div>
                {inline && !step.buttons.length && !mode && (
                  <button className="secondary-button" onClick={start}>Вернуться в раздел</button>
                )}
                {!inline && !step.buttons.length && !mode && (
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
        )
  if (inline)
    return (
      <section ref={ref} className="card panel management" aria-busy={action.isPending}>
        {content}
      </section>
    )
  return (
    <Dialog>
      {trigger ? (
        <DialogTrigger asChild onClick={start} disabled={action.isPending}>
          {trigger}
        </DialogTrigger>
      ) : (
        <DialogTrigger
          className={secondary ? 'secondary-button' : 'accent-button'}
          onClick={start}
          disabled={disabled || action.isPending}
        >
          {Mark && <Mark size={17} />}
          {label}
        </DialogTrigger>
      )}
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
        {content}
      </DialogContent>
    </Dialog>
  )
}
