'use client'
import { DevicePanel, type DeviceView } from './device-panel'
import { TelegramContact } from '@/components/telegram-contact'
import { useRouter } from 'next/navigation'
import { TeamMark } from './team-mark'
import { RenewalList, type RenewalGroup } from './renewal-list'
import { TeamSearch, ProStreamPanel, type ProStream } from './pro-stream-panel'
import { ProStreams, type ProStreamList } from './pro-streams'
import { YandexStreams, type YandexView } from './yandex-streams'
import { TeamDetails } from './team-details'
import { SubscriptionSettings } from './catalog-settings'
import { SubscriptionPrices } from './subscription-prices'
import { Secret, Login } from './secret'
import Link from 'next/link'
import { UserAvatar } from './user-avatar'
import { RecordCard, FieldList, type DetailFields, type AdminCard } from './admin-card'
import { Slot } from 'radix-ui'
import { createContext, useContext, useEffect, useRef, useState, Fragment, useLayoutEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Crown, Copy, Pencil, Settings, Plus, Search, Trash2, Check, UserPlus,
  ExternalLink,
  PlayCircle,
  CircleHelp,
  FileText,
  Monitor, MessageCircle, RefreshCw, MinusCircle,
  UserRound, Church, MapPin,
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
import { PersonPicker } from './person-picker'
import { AlertDialog, AlertDialogContent, AlertDialogCancel, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter } from './ui/alert-dialog'
import { Confirm } from './controls'
import { Textarea } from './ui/textarea'
import { ProductIcon, identify } from './subscription-card'
import { post, useHub } from '@/lib/data'
import { fetchFile } from '@/lib/api'
export { fetchFile } from '@/lib/api'
import { useToast } from './toast'
const actionIcons: Record<string, typeof Pencil> = {
  settings: Settings, search: Search, newstream: Plus, newmember: UserPlus, adminemail: Plus,
  ap: Check, re: X, de: Trash2, editmember: Pencil, editstream: Pencil,
}
function AdminOption({ option, busy, run }: { option: Option; busy: boolean; run: () => void }) {
  const title = clean(option.text)
  const row = option.streamRow
  if (row) return <button className="admin-option" disabled={busy} onClick={run}>
    <span>
      {row.owner ? <UserAvatar id={row.personId} name={row.owner} /> : <TeamMark name={row.name} />}
      <span className="grid gap-1 text-left"><strong>{row.name}</strong>
        <small className="muted">{row.owner || (row.seats ? 'Мест · ' + row.seats : 'Команда')}</small>
      </span>
    </span>
    <ChevronRight size={18} />
  </button>
  if (option.kind === 'device') return <button className="admin-option" disabled={busy} onClick={run}>
    <span><Monitor size={18}/><span className="grid gap-1">{title}<small className="muted">{option.subtitle}</small></span></span>
    <ChevronRight size={17}/>
  </button>
  const Icon = actionIcons[option.kind || ''] ||
    (/^(✏|Изменить|Редактировать)/iu.test(option.text) ? Pencil :
      /^(Добавить|Создать|Новый поток)/iu.test(title) ? Plus :
      /^(⚙|Настройки)/iu.test(option.text) ? Settings :
      /^(Удалить|Да, удалить)/iu.test(title) ? Trash2 :
      /^(✅|Подтвердить)/iu.test(option.text) ? Check :
      /^(❌|Отклонить)/iu.test(option.text) ? X : ChevronRight)
  const product = identify(option.text)
  const primary = Icon === Plus || Icon === Check
  return <button className={primary ? 'accent-button' : 'secondary-button' + (Icon === Trash2 ? ' decline' : '')}
    disabled={busy} onClick={run}>
    {product ? <ProductIcon id={product}/> : Icon !== ChevronRight && <Icon size={17}/>}{title}
  </button>
}

type Step = {
  deviceNotice?: string
  devicePanel?: DeviceView
  picker?: 'team' | 'yandex'
  teamCreator?: { fio: string; city: string; church: string }
  rolePicker?: { change: boolean; current?: string }
  accessGroups?: { label: string; options: { label: string; enabled: boolean; index: number }[] }[]
  yandex?: YandexView
  proStream?: ProStream
  renewalGroups?: RenewalGroup[]
  proStreams?: ProStreamList
  userDeleted?: boolean
  deleteUser?: { id: number; name: string; owned: number; memberships: number }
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
function deviceLabel(text: string) {
  const label = clean(text).trim()
  if (/^Все устройства потока/.test(label)) return <><Monitor size={17} />{label}</>
  if (/^устройства$/i.test(label)) return <><Monitor size={17} />Управление устройствами</>
  if (/^Заменить устройство/i.test(label)) return <><RefreshCw size={17} />{label}</>
  if (/^Отказаться от устройства/i.test(label)) return <><MinusCircle size={17} />{label}</>
  if (/^(Добавить|Назначить) устройство/i.test(label)) return <><Plus size={17} />{label}</>
  if (/^[☐□]/.test(label)) return <><Monitor size={17} />{label.slice(1).trim()}<ChevronRight size={16} /></>
  return label
}

function subscriptionText(text: string) {
  return clean(text)
    .replace('Напишите название устройства одним сообщением. Бот удалит сообщение.', 'Введи название устройства.')
    .replace('Напишите название нового устройства одним сообщением.', 'Введи название нового устройства.')
    .replace('Напишите название устройства одним сообщением. Сообщение с названием бот удалит.', 'Введи название устройства.')
    .split('\n').map((line, index) => {
    const name = line.replace(/^[\p{Extended_Pictographic}\uFE0F ]+/u, '').trim()
    const login = name.match(/^Логин:\s*(.+)$/)
    if (login) return <Fragment key={index}>{index > 0 && '\n'}<Login value={login[1]} /></Fragment>
    if (/^(Поток №\d+|Устройства:|Заявки на добавление:)/.test(name))
      return <Fragment key={index}>{index > 0 && '\n'}<strong className="stream-title">{name}</strong></Fragment>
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
  const { me } = useHub()
  const label = clean(option.text)
  const info = step.rolePicker && me.roleGuide?.find(item => item.label === label)
  const [role, ...person] = label.split(' · ')
  const developer = role === 'Разработчик'
  const revoke = label === 'Отключить доступ'
  const remove = label === 'Удалить из сотрудников'
  const restore = label === 'Восстановить доступ'
  const confirmAccess = remove || restore || revoke
  const roleChange = step.rolePicker?.change
  const current = step.rolePicker?.current === label
  const button = (
    <button
      className={
        revoke || remove
          ? 'secondary-button decline'
          : restore || label === 'Добавить' || label === 'Подтвердить'
            ? 'accent-button'
            : 'secondary-button'
      }
      disabled={pending || current}
      aria-pressed={step.rolePicker ? current : undefined}
      onClick={confirmAccess || roleChange ? undefined : run}
    >
      {info ? (
        <>
          <span>
            <strong>{label}</strong>
            <small>{info.description}</small>
            {!!info.extra.length && <small>Можно подключить · {info.extra.join(', ')}</small>}
          </span>
          {current ? <Check size={18} /> : <ChevronRight size={17} />}
        </>
      ) : step.text.includes('Администраторы') && person.length > 0 ? (
        <>
          <span className="staff-avatar">
            <UserAvatar id={option.personId} name={person[0].replace(/^@/, '')} />
            {developer && <Crown size={30} strokeWidth={1.6} className="staff-crown" aria-hidden />}
          </span>
          <span>{person.join(' · ')}<small>{role}
            {option.personId === me.telegramId && <span className="staff-self">Вы</span>}
          </small></span>
          <ChevronRight className="ml-auto" size={16} />
        </>
      ) : label}
    </button>
  )
  if (confirmAccess || (roleChange && !current))
    return (
      <Confirm
        title={remove ? 'Удалить из списка сотрудников?' : restore ? 'Восстановить доступ к CRM?' : revoke ? 'Отключить доступ к CRM?' : 'Назначить роль «' + label + '»?'}
        description={
          remove ? 'Доступ к CRM и администрированию в Telegram закроется. Личный кабинет, команды и подписки сохранятся. Вернуть сотрудника можно через «Добавить».'
          : restore ? 'Сотрудник снова получит прежнюю роль и дополнительные права в ХАБе и Telegram.'
          : revoke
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
export const ProductFlow = createContext<((props: Props) => void) | null>(null)

type Props = {
  inDialog?: boolean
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
export function FlowButton({ label, entry, context, teamId, product, secondary, disabled, trigger, inline = false, inDialog = false }: Props) {
  const ref = useRef<HTMLDivElement>(null),
    toast = useToast(),
    client = useQueryClient()
  const [step, setStep] = useState<Step>()
  const router = useRouter()
  const [deletion, setDeletion] = useState<Step>()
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
      if (result.proStream && typeof data.active === 'boolean')
        toast('Поток №' + result.proStream.number + (result.proStream.active ? ' открыт' : ' закрыт'))
      if (result.proStream?.view === 'teams' && data.teamId)
        toast((data.previousFlow ? 'Команда перенесена в поток №' : 'Команда добавлена в поток №') + result.proStream.number)
      if (step?.order && result.order) previousHeight.current = ref.current?.offsetHeight || 0
      if (result.userDeleted) {
        setDeletion(undefined)
        client.removeQueries({ type: 'inactive', predicate: q => String(q.queryKey[0]).startsWith('/api/admin/directory?') })
        router.replace('/admin/users')
        void client.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith('/api/') })
        toast('Пользователь удалён')
        return
      }
      setDeletion(result.deleteUser ? result : undefined)
      if (!result.deleteUser) setStep(result)
      ref.current?.scrollTo(0, 0)
      if ((entry === 'subscriptions' || entry === 'streams') && data.value && result.fields) {
        void client.invalidateQueries({ queryKey: ['/api/products'] })
        if (entry === 'streams') void client.invalidateQueries({ queryKey: ['/api/teams'] })
      } else if (data.value) {
        void client.invalidateQueries({ predicate: q => /^\/api\/(me$|teams|inbox|admin\/(directory|support|payments|inbox|overview))/.test(String(q.queryKey[0])) })
      } else if (!data.entry) void client.invalidateQueries()
    },
  })
  const { mutate } = action
  const started = useRef(false)
  useEffect(() => {
    if ((!inline && !inDialog) || started.current) return
    started.current = true
    mutate({ data: { entry, teamId, product } })
  }, [inline, inDialog, entry, teamId, product, mutate])
  function start() {
    setStep(undefined)
    action.mutate({ data: { entry, teamId, product } })
  }
  const access = entry === 'admins'
  const { me } = useHub()
  const manage = me.permissions.includes('admins.manage')
  const rootAccess = access && step && clean(step.text).trim() === 'Администраторы'
  const staffFirst = (option: Option) => Number(clean(option.text).startsWith('Разработчик · '))
  const options = rootAccess ? [...step.buttons].sort((a, b) => staffFirst(b) - staffFirst(a)) : step?.buttons
  const mode = step?.mode
  const editingSeats = entry === 'team_propresenter' && step?.text.includes('сколько мест оставить')
  const panel = step?.devicePanel
  const title = panel?.view === 'devices' ? 'Управление устройствами'
    : panel?.view === 'stream' ? 'Устройства в потоке №' + panel.number
    : step?.card ? step.card.kind === 'team' ? 'Команда' : 'Профиль' : label
  const back = step?.buttons.find(
    (b) =>
      !b.url &&
      ((entry === 'team_propresenter' && /к устройствам/i.test(b.text)) ||
        (inline && (b.kind === 'back' || (step.proStream?.view === 'devices'
          ? /К потоку/i.test(b.text) : /^[‹←]/.test(b.text)))) ||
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
    panel?.view === 'activation' ? Monitor : entry === 'broadcast'
      ? Megaphone
      : ['teams', 'teamCard', 'users', 'userCard', 'admins'].includes(entry)
        ? Users
        : entry === 'about_payment'
          ? Wallet
          : ['faq_hub', 'legal', 'tutorials'].includes(entry)
            ? BookOpen
            : PanelsTopLeft
  const openProductFlow = useContext(ProductFlow)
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
            selectPerson={(button, recipient) => action.mutate({ data: { token: step.token, action: button.index, recipient } })}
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
                {title}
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
                {step.deviceNotice && <p role="status">{step.deviceNotice}</p>}
                {rootAccess ? (
                  <h2>Сотрудники</h2>
                ) : step.accessGroups ? (
                  <section className="permission-list">
                    <strong>Права доступа</strong>
                    <p className="muted text-sm">{step.text}</p>
                    {step.accessGroups.map(({ label, options }) => (
                      <details key={label} open>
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
                ) : step.teamCreator ? (
                  <section className="stack">
                    <h2>Создание команды</h2>
                    <div className="flex items-center gap-2"><UserRound size={18}/>{step.teamCreator.fio}</div>
                    <div className="flex items-center gap-2"><MapPin size={18}/>{step.teamCreator.city}</div>
                    <div className="flex items-center gap-2"><Church className="shrink-0" size={18}/>{step.teamCreator.church}</div>
                    <p>Как создать название команды?</p>
                  </section>
                ) : step.picker === 'team' ? (
                  <TeamSearch key={step.token} busy={action.isPending}
                    add={team => action.mutate({ data: { token: step.token, selection: team.id } })} />
                ) : step.picker === 'yandex' ? (
                  <PersonPicker key={step.token} label="Продолжить" busy={action.isPending}
                    onConfirm={selection => action.mutate({ data: { token: step.token, selection } })} />
                ) : step.rolePicker ? (
                  <strong>{step.rolePicker.current ? 'Изменить роль' : 'Выбери роль'}</strong>
                ) : step.proStream ? (
                  <ProStreamPanel stream={step.proStream} fields={step.fields} buttons={step.buttons}
                    busy={action.isPending} error={action.error?.message}
                    run={(index, values) => action.mutate({ data: { token: step.token, action: index, ...values } })}/>
                ) : step.fields ? (
                  <FieldList data={step.fields} busy={action.isPending}
                    header={entry === 'subscriptions' && step.fields.product &&
                      <SubscriptionSettings key={step.fields.product} id={step.fields.product}/>}
                    save={(index, value) => action.mutate({ data: { token: step.token, action: index, value } })} />
                ) : step.card ? (
                  <RecordCard context={context} card={step.card} buttons={step.buttons} busy={action.isPending}
                    copy={step.card.kind === 'user' ? <CopyId value={String(step.card.person.id)} /> : undefined}
                    run={(button, value) => action.mutate({ data: { token: step.token, action: button.index, value } },
                      button.kind === 'owner' ? {
                        onSuccess: () => toast('Права администратора переданы'),
                        onError: error => toast(error.message),
                      } : undefined)} />
                ) : step.devicePanel ? (
                  <DevicePanel panel={step.devicePanel} options={step.buttons.filter(b => b !== back)} busy={action.isPending} choose={choose} />
                ) : inline && clean(step.text).trim() === label ? null : mode === 'receipt' ? (
                  <p>Приложи чек об оплате. Копия файла появится в личном чате с ботом.</p>
                ) : (
                  <StepText step={access && mode === 'text' ? { ...step,
                    text: step.text.replace('Отправьте Telegram ID пользователя.', 'Найди пользователя по нику, имени или Telegram ID.') } : step} />
                )}
                {step.buttons.some(b => b.subscriptionTeam) && <section className="directory" data-kind="teams">
                  {step.buttons.map(b => b.subscriptionTeam && <article key={b.index}>
                    <TeamDetails row={b.subscriptionTeam} choose={() => choose(b)} disabled={action.isPending || unavailable(b)}/>
                    <time>{new Date(b.subscriptionTeam.createdAt).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })}</time>
                  </article>)}
                </section>}
                {step.renewalGroups && <RenewalList groups={step.renewalGroups}/>}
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
                      <PersonPicker key={step.token} label="Продолжить" busy={action.isPending} />
                    ) : (
                      (mode === 'text' || mode === 'broadcast') && (
                        <Textarea
                          className={mode === 'broadcast' ? 'broadcast-text' : undefined}
                          aria-label={editingSeats ? 'Количество мест' : entry === 'team_propresenter' ? 'Название устройства' : 'Ответ'}
                          placeholder={editingSeats ? 'Сколько мест оставить?' : entry === 'team_propresenter' ? 'Например, Mac mini в зале' :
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
                    {!(mode === 'text' && access) && <button className="accent-button" disabled={action.isPending}>
                      {mode === 'receipt' ? 'Отправить чек' : 'Продолжить'}
                    </button>}
                  </form>
                )}
                {!step.devicePanel && !step.card && !step.accessGroups && step.proStream?.view !== 'card' && <div
                  className="flow-options"
                  data-devices={entry === 'team_propresenter' || undefined}
                  data-compact={step.rolePicker ? 'roles' : access && step.fields ? 'card' : undefined}
                  data-admin-list={rootAccess || undefined}
                  data-access={access || undefined}
                >
                  {step.rolePicker && !step.buttons.some(b => clean(b.text) === 'Суперадмин') &&
                    <button className="secondary-button" disabled>Суперадмин</button>}
                  {options?.filter(b => !step.proStream || (b.kind !== 'addteam' && b.kind !== 'addDevice'))
                    .filter((b) => !b.subscriptionTeam && !step.fields?.rows.some(row => row.index === b.index) && b !== back && !(inline && /^(?:‹|←)?\s*(?:меню|к управлению)$/i.test(clean(b.text))))
                    .map((b) =>
                      access && !b.url ? (
                        <AccessOption
                          key={b.index}
                          option={b}
                          step={step}
                          pending={action.isPending || unavailable(b)}
                          run={() => choose(b)}
                        />
                      ) : b.url?.match(/^tg:\/\/user\?id=[1-9]\d{0,15}$/) ? (
                        <TelegramContact key={b.index} id={Number(b.url.split('=')[1])} className="secondary-button">
                          {clean(b.text)} <ExternalLink size={15} />
                        </TelegramContact>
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
                          {/Чат потока/i.test(b.text) && <MessageCircle size={17} />}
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
                          {entry === 'team_propresenter' ? deviceLabel(b.text) : clean(b.text)}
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
  const target = deletion?.deleteUser
  const confirmDelete = deletion?.buttons.find(b => b.kind === 'confirmDelete')
  const cancelDelete = deletion?.buttons.find(b => b.kind === 'cancelDelete')
  const decide = (option: Option) => {
    if (!action.isPending) action.mutate({ data: { token: deletion?.token, action: option.index } })
  }
  if (inline)
    return (
      <section ref={ref} className="card panel management" aria-busy={action.isPending}>
        {content}
        {target && confirmDelete && cancelDelete &&
          <AlertDialog open onOpenChange={open => { if (!open) decide(cancelDelete) }}>
            <AlertDialogContent className="hub-confirm delete-account">
              <AlertDialogTitle>Удалить пользователя?</AlertDialogTitle>
              <div className="person-selected">
                <UserAvatar id={target.id} name={target.name} />
                <div className="person-info"><strong>{target.name}</strong><small>Telegram ID {target.id}</small></div>
              </div>
              <AlertDialogDescription>
                Удалятся профиль, обращения, приглашения, запись в Яндекс 360 и заявки пользователя.
                При следующем запуске бота он сможет зарегистрироваться заново.
              </AlertDialogDescription>
              <div className="delete-effects">
                <p><b>{target.owned}</b> Собственные команды. Удалятся вместе с подписками без возврата средств.</p>
                <p><b>{target.memberships}</b> Другие команды. Пользователь потеряет доступ к ним.</p>
              </div>
              <strong className="text-red-300">Отменить удаление нельзя.</strong>
              {action.error && <p role="alert">{action.error.message}</p>}
              <AlertDialogFooter>
                <AlertDialogCancel disabled={action.isPending}>Отмена</AlertDialogCancel>
                <button className="delete-user-action" disabled={action.isPending || unavailable(confirmDelete)}
                  onClick={() => decide(confirmDelete)}><Trash2 size={16}/>Удалить навсегда</button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>}
      </section>
    )
  const buttonClass = secondary ? 'secondary-button' : entry === 'team_propresenter' ? 'accent-button activation-button' : 'accent-button'
  const button = trigger ?? <button type="button" className={buttonClass}>{Mark && <Mark size={17} />}{label}</button>
  if (openProductFlow && !inDialog)
    return <Slot.Root onClick={() => openProductFlow({ label, entry, context, teamId, product })} {...{ disabled }}>
      {button}
    </Slot.Root>
  const dialog = (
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
              : entry === 'team_propresenter' ? 'workflow device-workflow' : 'workflow'
        }
        aria-describedby={undefined}
      >
        {content}
      </DialogContent>
  )
  if (inDialog) return dialog
  return (
    <Dialog>
      <DialogTrigger asChild onClick={start} disabled={disabled || action.isPending}>
        {button}
      </DialogTrigger>
      {dialog}
    </Dialog>
  )
}
