'use client'
import { useState } from 'react'
import Image from 'next/image'
import { fitPaymentIcon } from '@/lib/payment-icon'
import { formatSbp, sbpNumber } from '@/lib/sbp-phone'
import Link from 'next/link'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  CircleCheck,
  Copy,
  CreditCard,
  FileCheck2,
  FileUp,
  HandCoins,
  Info,
  Clock3,
  LoaderCircle,
  ReceiptText,
  RussianRuble,
  Send,
  ShoppingBag,
  UserRoundCheck,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { PersonPicker, PersonCard, type Person } from './person-picker'
import { Button } from './ui/button'
import { DialogClose, DialogTitle } from './ui/dialog'
import { Progress } from './ui/progress'
import { ProductLogo } from './subscription-card'
import { useHub } from '@/lib/data'
import { isReceiptUpload } from '@/lib/receipt-file'

export type Order = {
  inviteLater?: boolean
  recipient?: Person
  screen: string
  product: string
  name: string
  rub?: number | null
  usd?: number | null
  byCard: boolean
  bank?: string
  notice?: string
  extension?: boolean
  methodIcons?: Record<string, { icon: string; zoom?: number }>
  transfer?: { zoom?: number; icon?: string; method: string; details: string; receiver?: string }
}
export type Option = { subscriptionTeam?: import('./team-details').TeamRow; subtitle?: string; streamRow?: { name: string; owner?: string; personId?: number; seats?: number }; pickRecipient?: boolean; permission?: string; additionalPermission?: string; personId?: number; text: string; index: number; kind?: string; url?: string }
const standardStages = [
  { title: 'Заказ', Icon: ShoppingBag },
  { title: 'Способ', Icon: Wallet },
  { title: 'Перевод', Icon: HandCoins },
  { title: 'Чек', Icon: ReceiptText },
]
function Stages({ active, member }: { active: number; member: boolean }) {
  const stages = member ? [...standardStages.slice(0, 2), { title: 'Участник', Icon: UserRoundCheck },
    ...standardStages.slice(2)] : standardStages
  const last = stages.length - 1
  return (
    <div className={member ? 'checkout-track member-track' : 'checkout-track'}>
      <Progress
        aria-label="Оформление заказа"
        value={(100 * Math.min(active, last)) / last}
        aria-valuetext={stages[active]?.title || 'Чек отправлен'}
      />
      <ol>
        {stages.map(({ title, Icon }, i) => (
          <li
            key={title}
            aria-current={active === i ? 'step' : undefined}
            className={i < active ? 'passed' : ''}
          >
            <span>{i < active ? <Check /> : <Icon />}</span>
            {title}
          </li>
        ))}
      </ol>
    </div>
  )
}
const marks: Record<string, string> = {
  alfa: 'alfabank', tbank: 'tbank', ozon: 'ozon', sbp: 'sbp',
  crypto_method: 'usdt', trc20: 'tron', erc20: 'ethereum', ton: 'ton', bybit: 'bybit',
}
const options: Record<string, [string, string, LucideIcon?]> = {
  rub_methods: ['Рубли', 'Карта или СБП', RussianRuble],
  crypto_method: ['USDT', 'Кошелёк или Bybit'],
  card: ['На карту', 'По номеру карты', CreditCard],
  sbp: ['СБП', 'По номеру телефона'],
  tbank: ['Т-Банк', ''],
  ozon: ['Ozon Банк', ''],
  alfa: ['Альфа-Банк', ''],
  mir: ['Мир', 'Выбор банка'],
  mastercard: ['Mastercard', 'Перевод на карту'],
  trc20: ['TRC20', 'Сеть TRON'],
  erc20: ['ERC20', 'Сеть Ethereum'],
  ton: ['TON', 'Сеть TON'],
  bybit: ['Bybit', 'Внутренний перевод'],
}
export function PaymentSymbol({ kind, icon, zoom = 100 }: { kind: string; icon?: string; zoom?: number }) {
  if (icon) return (
    <span className="payment-symbol custom-payment-icon">
      <Image key={icon} style={{ scale: zoom / 100 }} src={icon} width={42} height={42} alt="" unoptimized
        onLoad={event => fitPaymentIcon(event.currentTarget)} />
    </span>
  )
  const Icon = options[kind]?.[2]
  const logo = marks[kind]
  if (logo)
    return (
      <Image
        className="payment-symbol"
        width={42}
        height={42}
        src={'/icons/payment/' + logo + '.svg'}
        alt=""
        unoptimized
      />
    )
  return (
    <span aria-hidden className={'payment-symbol pay-' + kind}>
      {Icon ? (
        <Icon />
      ) : kind === 'mastercard' ? (
        <svg viewBox="0 0 34 24">
          <circle cx="12" cy="12" r="10" fill="#ff3939" />
          <circle cx="22" cy="12" r="10" fill="#ffad00" opacity=".88" />
        </svg>
      ) : (
        kind === 'mir' ? 'МИР' : <Wallet />
      )}
    </span>
  )
}
function amount(value: number | undefined | null, unit: string) {
  return value == null ? '' : value.toLocaleString('ru-RU', { maximumFractionDigits: 6 }) + ' ' + unit
}
function Transfer({ order }: { order: Order }) {
  const [state, set] = useState<'copied' | 'manual'>()
  const data = order.transfer!
  const crypto = order.screen === 'crypto_payment'
  const phone = !crypto && !order.byCard
  const label = crypto
    ? data.method === 'BYBIT'
      ? 'Получатель Bybit'
      : 'Адрес кошелька'
    : order.byCard
      ? 'Номер карты'
      : 'Номер телефона'
  return (
    <div className="transfer">
      <div className="payment-data">
        <span>{crypto ? 'Сеть' : 'Способ'}</span>
        <strong>
          {(data.icon || (!crypto && order.bank)) && <PaymentSymbol kind={order.bank || 'crypto_method'} icon={data.icon} zoom={data.zoom} />}
          {data.method}
        </strong>
      </div>
      {data.receiver && (
        <div className="payment-data">
          <span>Получатель</span>
          <strong>{data.receiver}</strong>
        </div>
      )}
      <div className="copy-transfer">
        <div>
          <small>{label}</small>
          <code>{(phone ? formatSbp(data.details) : data.details) || 'Реквизиты недоступны'}</code>
        </div>
        {data.details && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Скопировать реквизиты"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(phone ? sbpNumber(data.details) : data.details)
                set('copied')
              } catch {
                set('manual')
              }
            }}
          >
            {state === 'copied' ? <Check /> : <Copy />}
          </Button>
        )}
      </div>
      {state && (
        <small role="status">
          {state === 'copied' ? 'Реквизиты скопированы' : 'Выдели реквизиты и скопируй вручную'}
        </small>
      )}
      <p className="checkout-hint">
        <Info />
        {crypto ? 'Перед переводом сверь сеть и реквизиты.' : 'Оставь поле комментария к переводу пустым.'}
      </p>
    </div>
  )
}
function Upload({ busy, upload }: { busy: boolean; upload: (file: File) => void }) {
  const [file, select] = useState<File>()
  const error =
    file &&
    (!file.size
      ? 'Файл пуст'
      : file.size > 8 * 1024 * 1024
        ? 'Размер файла больше 8 МБ'
        : !isReceiptUpload(file)
          ? 'Выбери изображение или PDF'
          : '')
  return (
    <form
      className="receipt-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (file && !error && !busy) upload(file)
      }}
    >
      <label className={file && !error ? 'checkout-drop ready' : 'checkout-drop'}>
        <input
          type="file"
          aria-label="Выбрать чек"
          accept="image/*,application/pdf,.pdf,.jpg,.jpeg,.jfif,.png,.webp,.heic,.heif,.avif,.tif,.tiff,.bmp,.gif"
          required
          disabled={busy}
          onChange={(e) => select(e.target.files?.[0])}
        />
        {file && !error ? <FileCheck2 /> : <FileUp />}
        <strong>{file?.name || 'Выбери файл с чеком'}</strong>
        <small>{file ? 'Выбрать другой файл' : 'Фото или PDF до 8 МБ'}</small>
      </label>
      {error && <p role="alert">{error}</p>}
      <p className="checkout-hint">
        <Info />
        Копия чека появится в личном чате с ботом.
      </p>
      <Button className="checkout-cta" disabled={busy || !file || !!error}>
        <Send />
        Отправить на проверку
      </Button>
    </form>
  )
}
type Props = {
  order: Order
  buttons: Option[]
  teamId?: string
  busy: boolean
  selectPerson: (option: Option, recipient: number) => void
  choose: (option: Option) => void
  upload: (file: File) => void
  error?: string
}
export function Checkout({ order, buttons, teamId, busy, choose, selectPerson, upload, error }: Props) {
  const { teams } = useHub()
  const team = teams.find((t) => t.id === teamId)
  // The pending cart clears as soon as the receipt goes into review.
  const [cartIcons] = useState(() => team?.cart.map((item) => item.product) ?? [])
  const { screen, transfer } = order
  const intro = screen === 'add_volunteer',
    member = order.product === 'add_member',
    done = screen === 'submitted'
  const pickMember = member && !order.inviteLater && !intro
  const currency = screen === 'payment',
    receipt = screen === 'receipt'
  const [method, setMethod] = useState<Option>()
  const picking = method && buttons.includes(method)
  const baseStage = done ? 4 : receipt ? 3 : transfer ? 2 : intro || (currency && !member) ? 0 : 1
  const active = picking ? 2 : pickMember && baseStage >= 2 ? baseStage + 1 : baseStage
  const back = buttons.find((b) => b.kind === 'back' || /назад/i.test(b.text))
  const ways = buttons.find((b) => b !== back && b.kind === 'payment')
  const catalog = buttons.find((b) => b.url === '/catalog')
  const choices = buttons.filter((b) => b !== back && b !== ways && b !== catalog)
  const rub = amount(order.rub, '₽'),
    usd = amount(order.usd, 'USDT')
  const crypto =
    screen === 'crypto_method' || screen === 'crypto_payment' || ((receipt || done) && !transfer?.receiver)
  const price = crypto ? usd : rub || usd
  const heading: Record<string, string> = {
    payment: 'Выбери валюту оплаты',
    rub_methods: 'Выбери способ перевода',
    rub_card_methods: 'Выбери платёжную систему',
    rub_sbp_methods: order.byCard ? 'Карта получателя' : 'Банк получателя · СБП',
    crypto_method: 'Выбери сеть или сервис',
    rub_payment: 'Реквизиты для перевода',
    crypto_payment: 'Реквизиты для перевода',
    receipt: 'Прикрепи чек',
  }
  return (
    <>
      <header className="checkout-head">
        {(picking || back) && (
          <Button variant="ghost" className="flow-back" disabled={busy} onClick={() => picking ? setMethod(undefined) : back && choose(back)}>
            <ArrowLeft />
            <span>Назад</span>
          </Button>
        )}
        {!back && currency && order.product === 'cart' && (
          <DialogClose asChild data-slot="back-to-cart">
            <Button variant="ghost" className="flow-back" aria-label="Вернуться в корзину">
              <ArrowLeft />
              <span>Назад</span>
            </Button>
          </DialogClose>
        )}
        <DialogTitle>
          {member ? order.inviteLater && !intro ? 'Оплатить место' : 'Добавить участника' : order.extension ? 'Продлить подписку' : 'Оформить заказ'}
        </DialogTitle>
      </header>
      {!intro && <Stages active={active} member={pickMember} />}
      <div className="checkout-body" key={picking ? 'recipient' : screen} aria-busy={busy}>
        <div className="order-summary">
          {order.product === 'cart' && cartIcons.length ? (
            <span className="order-icons">
              {cartIcons.slice(0, 3).map((id, i) => (
                <ProductLogo key={i} id={id} />
              ))}
            </span>
          ) : (
            <ProductLogo id={order.product} />
          )}
          <div className="grow">
            <strong>{member ? '1 место в команде' : order.name}</strong>
            {team && (
              <small>
                {team.name}
                {!member && !order.extension && ' · 1 год'}
              </small>
            )}
          </div>
          {!currency && (
            <div className="order-price">
              {price || 'По договорённости'}
              {intro && usd && <small>или {usd}</small>}
            </div>
          )}
        </div>
        {(error || order.notice) && <p role="alert">{error || order.notice}</p>}
        {member && order.recipient && <PersonCard person={order.recipient} />}
        {picking && teamId ? <>
          <h3>Выбери участника</h3>
          <PersonPicker teamId={teamId} label="Перейти к переводу" busy={busy}
            onConfirm={id => selectPerson(method, id)} />
        </> : done ? (
          <div className="checkout-result">
            <CircleCheck />
            <strong>Чек на проверке</strong>
            <p>
              {order.inviteLater
                ? 'После проверки чека в команде появится свободное место. Выбери участника или передай ему одноразовый код.'
                : member
                ? 'После подтверждения оплаты выбранный участник получит приглашение в кабинете.'
                : 'Статус заказа появится в разделе «Платежи».'}
            </p>
            <Button asChild className="checkout-cta">
              <Link href="/payments">К платежам</Link>
            </Button>
          </div>
        ) : (
          <>
            <h3 aria-live="polite">{intro ? 'Когда выбрать участника?' : heading[screen]}</h3>
            {order.extension && currency && (
              <p className="checkout-hint">
                <Info />К сроку подписки добавится год. Оставшиеся дни сохранятся.
              </p>
            )}
            {receipt ? <Upload upload={upload} busy={busy} /> : transfer ? <Transfer order={order} /> : null}
            <div className="payment-choices">
              {choices.map((b) => {
                const kind = b.kind || ''
                if (intro && (kind === 'pay_product' || kind === 'pay_later')) {
                  const later = kind === 'pay_later'
                  return <Button key={b.index} variant="ghost" className="payment-choice seat-choice"
                    disabled={busy} onClick={() => choose(b)}>
                    <span className="payment-symbol">{later ? <Clock3 /> : <UserRoundCheck />}</span>
                    <span className="grow">
                      <strong>{later ? 'Пригласить позже' : 'Выбрать сейчас'}</strong>
                      <small>{later
                        ? 'Оплати место. Потом найди человека в ХАБе или отправь ему код.'
                        : 'Выбери человека до перевода. После проверки чека он получит приглашение.'}</small>
                    </span>
                    <ChevronRight className="next-option" />
                  </Button>
                }
                if (kind === 'paid' || kind === 'pay_product')
                  return (
                    <Button
                      key={b.index}
                      className="checkout-cta"
                      disabled={busy || (!!transfer && !transfer.details)}
                      onClick={() => b.pickRecipient ? setMethod(b) : choose(b)}
                    >
                      {kind === 'paid' ? 'Я оплатил' : member ? 'Выбрать способ оплаты' : 'Перейти к оплате'}
                      <ArrowRight />
                    </Button>
                  )
                const [title, hint] = screen === 'rub_sbp_methods' || screen === 'crypto_method' ? [b.text, ''] : options[kind] || [b.text, '']
                return (
                  <Button
                    key={b.index}
                    variant="ghost"
                    className="payment-choice"
                    disabled={busy}
                    onClick={() => b.pickRecipient ? setMethod(b) : choose(b)}
                  >
                    <PaymentSymbol kind={kind} {...order.methodIcons?.[kind]} />
                    <span className="grow">
                      <strong>{title}</strong>
                      {hint && <small>{hint}</small>}
                    </span>
                    {currency && <b>{kind === 'rub_methods' ? rub : usd || 'По договорённости'}</b>}
                    <ChevronRight className="next-option" />
                  </Button>
                )
              })}
            </div>
            {intro && (
              <small className="checkout-foot">
                <Info />
                Если удалить участника, место снова станет свободным.
              </small>
            )}
            {choices.some((b) => b.kind === 'paid') && (
              <small className="checkout-foot">
                <ReceiptText />
                На следующем шаге прикрепи чек
              </small>
            )}
            {ways && (
              <Button variant="link" className="checkout-link" disabled={busy} onClick={() => choose(ways)}>
                Изменить способ оплаты
              </Button>
            )}
            {catalog && (
              <DialogClose asChild>
                <Link className="checkout-link" href="/catalog">
                  Вернуться в каталог
                </Link>
              </DialogClose>
            )}
          </>
        )}
      </div>
      {busy && <LoaderCircle className="checkout-busy animate-spin" size={16} aria-label="Загрузка" />}
    </>
  )
}
