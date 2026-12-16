'use client'
import { ProStreams, type ProStreamList } from './pro-streams'
import { YandexStreams, type YandexView } from './yandex-streams'
import { SubscriptionPrices } from './subscription-prices'
import { Secret } from './secret'
import Link from 'next/link'
import { UserAvatar } from './user-avatar'
import { RecordCard, FieldList, type DetailFields, type AdminCard } from './admin-card'
import { useEffect, useRef, useState, Fragment, useLayoutEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Copy, Pencil, Settings, Plus, Search, Trash2, Check, UserPlus,
  ExternalLink,
  PlayCircle,
  CircleHelp,
  FileText,
  Monitor,
  UserRound,
  ChevronRight,
  ArrowLeft,
  BookOpen,
  CircleCheck,
  Download,
  FileUp,
  X,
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
import { post, useData, useHub } from '@/lib/data'
import { authHeader } from '@/lib/telegram'
import { useToast } from './toast'
const actionIcons: Record<string, typeof Pencil> = {
  settings: Settings, search: Search, newstream: Plus, newmember: UserPlus, adminemail: Plus,
  ap: Check, re: X, de: Trash2, editmember: Pencil, editstream: Pencil,
}
function AdminOption({ option, busy, run }: { option: Option; busy: boolean; run: () => void }) {
  const title = clean(option.text)
  const Icon = actionIcons[option.kind || ''] ||
    (/^(✏|Изменить|Редактировать)/iu.test(option.text) ? Pencil :
      /^(➕|Добавить|Создать)/iu.test(option.text) ? Plus :
      /^(⚙|Настройки)/iu.test(option.text) ? Settings :
      /^(Удалить|🗑)/iu.test(option.text) ? Trash2 :
      /^(✅|Подтвердить)/iu.test(option.text) ? Check :
      /^(❌|Отклонить)/iu.test(option.text) ? X : ChevronRight)
  return <button className="admin-option" disabled={busy} onClick={run}>
    <span>{identify(option.text) && <ProductIcon id={identify(option.text)!} />}{title}</span><Icon size={18} />
  </button>
}

type Step = {
  rolePicker?: { change: boolean; current?: string }
  accessGroups?: { label: string; options: { label: string; enabled: boolean; index: number }[] }[]
  yandex?: YandexView
  proStreams?: ProStreamList
  card?: AdminCard
  fields?: DetailFields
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
export function LessonMedia({ videoRef, onTime, onReady, onEnded, onRate, token, path = '/api/workflow/media', photo = false, title = 'Видеоурок' }: {
  onReady?: (video: HTMLVideoElement) => void
  onEnded?: () => void
  onRate?: (speed: number) => void
  videoRef?: React.RefObject<HTMLVideoElement | null>; onTime?: (video: HTMLVideoElement) => void
  token?: string; path?: string; photo?: boolean; title?: string
}) {
  const [src, setSrc] = useState('')
  const [failed, fail] = useState(false)
  useEffect(() => {
    let url = ''
    const controller = new AbortController()
    fetchFile(path, token, controller.signal)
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
  }, [path, token])
  if (failed)
    return (
      <div className="stack">
        <p role="alert">Не удалось открыть материал.</p>
        <FileButton path={path} token={token} label="Скачать файл" />
      </div>
    )
  if (src && photo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={title} onError={() => fail(true)} />
  }
  return src ? (
    <video ref={videoRef} onSeeked={e => onTime?.(e.currentTarget)} onTimeUpdate={e => onTime?.(e.currentTarget)}
      onEnded={onEnded} onRateChange={e => onRate?.(e.currentTarget.playbackRate)}
      onLoadedMetadata={e => { onReady?.(e.currentTarget); onTime?.(e.currentTarget) }} aria-label={title} className="lesson-video" src={src} controls playsInline onError={() => fail(true)} />
  ) : (
    <div role="status" className="skeleton h-32 grid place-items-center">
      Загрузка материала…
    </div>
  )
}
function BroadcastFiles() {
  const input = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<string[]>([])
  return (
    <div className="broadcast-attachments">
      <label className="flow-file">
        <FileUp size={18} />
        <span aria-live="polite">
          {files.length > 1 ? `Выбрано файлов · ${files.length}` : files[0] || 'Документ или до 10 фото и видео MP4'}
        </span>
        <input ref={input} type="file" multiple name="file" aria-label="Прикрепить файлы"
          onChange={event => setFiles(Array.from(event.currentTarget.files ?? [], file => file.name))}
        />
      </label>
      {files.length > 0 && (
        <button type="button" className="icon-button" aria-label="Убрать вложения" onClick={() => {
          if (input.current) input.current.value = ''
          setFiles([])
        }}>
          <X size={16} />
        </button>
      )}
    </div>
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
function subscriptionText(text: string) {
  return clean(text).split('\n').map((line, index) => {
    const name = line.replace(/^[\p{Extended_Pictographic}\uFE0F ]+/u, '').trim()
    const id = /^(?:Pro ?Presenter|ProContent|Church Motion Graphics|Sunday Screens|Church Goods Studio|Story ?Loops?|Яндекс 360)$/i.test(name)
      ? identify(name) : undefined
    return <Fragment key={index}>
      {index > 0 && '\n'}
      {id ? <span className="flow-product"><ProductIcon id={id} />{name}</span> : line}
    </Fragment>
  })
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
            {subscriptionText(before)}
            <Secret value={step.text.slice(offset, pos)} />
          </Fragment>
        )
      })}
      {subscriptionText(step.text.slice(pos))}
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
  const label = clean(option.text)
  const [role, ...person] = label.split(' · ')
  const revoke = label === 'Отключить доступ'
  const roleChange = step.rolePicker?.change
  const current = step.rolePicker?.current === label
  const button = (
    <button
      className={
        revoke
          ? 'secondary-button decline'
          : label === 'Добавить' || label === 'Подтвердить'
            ? 'accent-button'
            : 'secondary-button'
      }
      disabled={pending || current}
      aria-pressed={step.rolePicker ? current : undefined}
      onClick={revoke || roleChange ? undefined : run}
    >
      {step.text.includes('Администраторы') && person.length > 0 ? (
        <>
          <UserAvatar id={option.personId} name={person[0].replace(/^@/, '')} />
          <span>{person.join(' · ')}<small>{role}</small></span>
          <ChevronRight className="ml-auto" size={16} />
        </>
      ) : label}
    </button>
  )
  if (revoke || (roleChange && !current))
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
  context?: string
  teamId?: string
  product?: string
  secondary?: boolean
  disabled?: boolean
}
function CandidateSearch() {
  const [value, set] = useState('')
  const [term, search] = useState('')
  const [chosen, select] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => search(value.trim()), 240)
    return () => clearTimeout(timer)
  }, [value])
  const result = useData<{ items: { telegramId: number; fio?: string; username?: string }[] }>(
    '/api/admin/directory?kind=candidates&q=' + encodeURIComponent(term), 30000,
    !!term && !chosen && value.trim() === term)
  return <>
    <Input name="text" value={value} aria-label="Ник, имя или Telegram ID"
      placeholder="Ник, имя или Telegram ID" required maxLength={80}
      pattern="[1-9][0-9]{0,14}" title="Выбери пользователя из списка или введи Telegram ID"
      onChange={event => { set(event.target.value); select('') }} />
    {chosen ? <strong>{chosen}</strong> : term && term === value.trim() &&
      <div className="rows">
        {result.isLoading ? 'Ищем…' : result.isError ? 'Не удалось загрузить список' :
          !result.data?.items.length ? 'Пользователь не найден' : result.data.items.map(user => {
            const name = [user.fio, user.username && '@' + user.username].filter(Boolean).join(' · ')
            return <button type="button" className="row" key={user.telegramId}
              onClick={() => { select(name || String(user.telegramId)); set(String(user.telegramId)) }}>
              <UserRound size={17} /><span className="grow">{name}<small>ID {user.telegramId}</small></span>
            </button>
          })}
      </div>}
  </>
}

export function FlowButton({ label, entry, context, teamId, product, secondary, disabled, trigger, inline = false }: Props) {
  const ref = useRef<HTMLDivElement>(null),
    toast = useToast(),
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
      if (entry === 'subscriptions' && data.value && result.fields) {
        void client.invalidateQueries({ queryKey: ['/api/products'] })
      } else if (data.value) {
        void client.invalidateQueries({ predicate: q => /^\/api\/(me$|teams|admin\/(directory|support|payments))/.test(String(q.queryKey[0])) })
      } else if (!data.entry) void client.invalidateQueries()
    },
  })
  const { mutate } = action
  const started = useRef(false)
  useEffect(() => {
    if (!inline || started.current) return
    started.current = true
    mutate({ data: { entry, teamId, product } })
  }, [inline, entry, teamId, product, mutate])
  function start() {
    setStep(undefined)
    action.mutate({ data: { entry, teamId, product } })
  }
  const access = entry === 'admins'
  const { me } = useHub()
  const manage = me.permissions.includes('admins.manage')
  const rootAccess = access && step && clean(step.text).trim() === 'Администраторы'
  const mode = step?.mode
  const back = step?.buttons.find(
    (b) =>
      !b.url &&
      ((inline && (b.kind === 'back' || /^[‹←]/.test(b.text))) ||
        (access && b.text.startsWith('←')) ||
        /^(?:назад|вернуться|предыдущая)$/i.test(
          clean(b.text)
            .replace(/^[‹←]\s*/, '')
            .trim(),
        )),
  )
  const recordRoot = (entry === 'userCard' || entry === 'teamCard') &&
    (step?.card || (product && back && /к команде/i.test(back.text)))
  const showBack = back && !rootAccess && !recordRoot && !/^[‹←]?\s*(?:меню|к управлению)$/i.test(back.text)
  const unavailable = (button: Option) => [button.permission, button.additionalPermission]
    .some(permission => permission && !me.permissions.includes(permission))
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
  if (inline && entry === 'streams' && step?.proStreams)
    return <ProStreams data={step.proStreams} buttons={step.buttons} choose={choose}
      busy={action.isPending} error={action.error?.message} />
  if (inline && entry === 'yandex' && step?.yandex)
    return <section aria-busy={action.isPending}>
      {action.error && <p role="alert" className="text-orange-300">{action.error.message}</p>}
      <YandexStreams data={step.yandex} buttons={step.buttons} busy={action.isPending}
        choose={choose} create={text => action.mutate({ data: { token: step.token, text } })} />
    </section>
  if (inline && entry === 'subscriptions' && step && back && /меню/i.test(back.text)) {
    const options = step.buttons.filter(button => button !== back)
    if (options.length && options.every(button => !button.url && identify(button.text)))
      return <SubscriptionPrices options={options} choose={choose} unavailable={unavailable}
        busy={action.isPending} error={action.error?.message}/>
  }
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
            {(!inline || showBack) && <div className="flow-header">
              {back && showBack && (
                <Button
                  variant="ghost"
                  className="flow-back"
                  disabled={action.isPending}
                  onClick={() => choose(back)}
                >
                  <ArrowLeft />
                  {inline ? clean(back.text).replace(/^[‹←]\s*/, '') : 'Назад'}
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
                {step?.card ? step.card.kind === 'team' ? 'Команда' : 'Профиль' : label}
                {action.isPending && <LoaderCircle className="animate-spin" size={18} />}
              </DialogTitle>}
            </div>}
            {inline && !step && !action.isError && <div className="route-loading" role="status" aria-label="Загрузка"><div className="skeleton h-10 w-48" /><div className="skeleton h-44" /></div>}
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
              <div key={step.accessGroups ? 'permissions' : step.token} className="stack">
                {rootAccess ? (
                  <p className="muted text-sm">Выбери администратора, чтобы посмотреть его права.</p>
                ) : step.accessGroups ? (
                  <section className="permission-list">
                    <strong>Права доступа</strong>
                    <p className="muted text-sm">{step.text}</p>
                    {step.accessGroups.map(({ label, options }) => (
                      <details key={label}>
                        <summary>{label}<small>{options.filter(o => o.enabled).length} из {options.length}</small>
                          <ChevronRight size={16} />
                        </summary>
                        {options.map(o => (
                          <button key={o.label} role="switch" aria-checked={o.enabled}
                            aria-label={label + ' · ' + o.label}
                            disabled={!manage || action.isPending || o.index < 0}
                            onClick={() => choose(step.buttons[o.index])}>
                            {o.label}<span aria-hidden />
                          </button>
                        ))}
                      </details>
                    ))}
                  </section>
                ) : step.rolePicker ? (
                  <strong>{step.rolePicker.current ? 'Изменить роль' : 'Выбери роль'}</strong>
                ) : step.fields ? (
                  <FieldList data={step.fields} busy={action.isPending}
                    save={(index, value) => action.mutate({ data: { token: step.token, action: index, value } })} />
                ) : step.card ? (
                  <RecordCard context={context} card={step.card} buttons={step.buttons} busy={action.isPending}
                    copy={step.card.kind === 'user' ? <CopyId value={String(step.card.person.id)} /> : undefined}
                    run={(button, value) => action.mutate({ data: { token: step.token, action: button.index, value } },
                      button.kind === 'owner' ? {
                        onSuccess: () => toast('Владение передано'),
                        onError: error => toast(error.message),
                      } : undefined)} />
                ) : inline && clean(step.text).trim() === label ? null : mode === 'receipt' ? (
                  <p>Приложи чек об оплате. Копия файла появится в личном чате с ботом.</p>
                ) : (
                  <StepText step={access && mode === 'text' ? { ...step,
                    text: step.text.replace('Отправьте Telegram ID пользователя.', 'Найди пользователя по нику, имени или Telegram ID.') } : step} />
                )}
                {step.media === 'video' ? (
                  <LessonMedia key={step.token} token={step.token} />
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
                      <CandidateSearch key={step.token} />
                    ) : (
                      (mode === 'text' || mode === 'broadcast') && (
                        <Textarea
                          className={mode === 'broadcast' ? 'broadcast-text' : undefined}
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
                    {mode === 'broadcast' ? <BroadcastFiles /> : mode !== 'text' && (
                      <label className="field flow-file">
                        <FileUp size={20} />
                        <span>Файл до 8 МБ · копия в Telegram</span>
                        <input
                          type="file"
                          accept={mode === 'receipt' ? 'image/*,application/pdf' : 'image/*,video/mp4'}
                          name="file"
                          required
                        />
                      </label>
                    )}
                    <button className="accent-button" disabled={action.isPending}>
                      {mode === 'receipt' ? 'Отправить чек' : 'Продолжить'}
                    </button>
                  </form>
                )}
                {!step.card && !step.accessGroups && <div
                  className="flow-options"
                  data-compact={step.rolePicker ? 'roles' : access && step.fields ? 'card' : undefined}
                  data-admin-list={rootAccess || undefined}
                  data-access={access || undefined}
                >
                  {step.rolePicker && !step.buttons.some(b => clean(b.text) === 'Суперадмин') &&
                    <button className="secondary-button" disabled>Суперадмин</button>}
                  {step.buttons
                    .filter((b) => !step.fields?.rows.some(row => row.index === b.index) && b !== back && !(inline && /^(?:‹|←)?\s*(?:меню|к управлению)$/i.test(clean(b.text))))
                    .map((b) =>
                      access && !b.url ? (
                        <AccessOption
                          key={b.index}
                          option={b}
                          step={step}
                          pending={action.isPending || unavailable(b)}
                          run={() => choose(b)}
                        />
                      ) : b.url?.startsWith('/') ? (
                        <Link className="secondary-button" key={b.index} href={b.url}>{clean(b.text)}</Link>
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
                      ) : inline ? (
                        <AdminOption key={b.index} option={b} busy={action.isPending || unavailable(b)} run={() => choose(b)} />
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
                  {rootAccess && !manage && <button className="accent-button" disabled>Добавить</button>}
                  {access && step.fields && !manage &&
                    <button className="secondary-button decline" disabled>Отключить доступ</button>}
                </div>}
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
        <DialogTrigger asChild onClick={start} disabled={disabled || action.isPending}>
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
