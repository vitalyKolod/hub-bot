import { activeSubscriptions, renewalSummary } from '@/lib/renewals'
import { useCartChange } from '@/lib/cart'
import { RenewalArt, SubscriptionArt } from './empty-art'
import { SubscriptionTerm, TermBar } from './subscription-term'
import { SnowSwitch } from './winter'
import { expandCard, RollingValue } from './hub-motion'
import { UserAvatar } from './user-avatar'
import { Inbox } from './inbox'
import { ArrowLeft } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { ProductIcon } from './subscription-card'
import Link from 'next/link'
import {
  UsersRound,
  ChevronRight,
  CalendarClock,
  Plus,
  Layers3,
} from 'lucide-react'
import { useHub, count } from '@/lib/data'
import type { Subscription } from '@/lib/types'
import { useId, useRef, useState } from 'react'
import { Dialog, DialogContent, DialogTitle } from './ui/dialog'
import { StatusBadge } from './status-badge'
import dynamic from 'next/dynamic'
import { TeamSelect, CartLink } from './app-shell'
const FlowButton = dynamic(() => import('./flow').then(module => module.FlowButton), {
  loading: () => <button disabled className="accent-button">Продлить</button>,
})
const SubscriptionInfo = dynamic(() => import('./product-info').then(module => module.SubscriptionInfo))

export function Heading({
  title,
  back,
  tools = true,
  children,
}: {
  title: string | React.ReactElement
  back?: [string, string]
  tools?: boolean
  children?: React.ReactNode
}) {
  return (
    <header className="page-heading">
      <BackLink key={back?.[0]} custom={back} />
      <div className="heading">
        {typeof title === 'string' ? <h1>{title}</h1> : title}
        <div className="tools">
          {tools && <TeamSelect />}
          <div className="desktop-tools toolbar">
            <SnowSwitch /><Inbox />
            <CartLink />
          </div>
        </div>
        {children}
      </div>
    </header>
  )
}
export function BackLink({ custom }: { custom?: [string, string] } = {}) {
  const path = usePathname()
  const back = custom ?? (path.startsWith('/catalog/')
    ? ['/catalog', 'В каталог']
    : path.startsWith('/teams/')
      ? ['/teams', 'К командам']
      : path.startsWith('/admin/support/')
        ? ['/admin/support', 'К обращениям']
        : path.startsWith('/admin/')
          ? ['/admin', 'В CRM']
          : path.startsWith('/support/')
            ? ['/support', 'К обращениям']
            : ['/news', '/forum', '/guide', '/payments', '/profile', '/library', '/learning', '/subscriptions', '/teams', '/catalog', '/support'].includes(path)
              ? ['/', 'На главную']
              : null)
  return back ? (
    <Link prefetch={false} className="backlink" href={back[0]}>
      <ArrowLeft size={17} />
      {back[1]}
    </Link>
  ) : null
}
// One static ribbon. Only the outer SVG moves, without recalculating the curves per frame.
const teamWave = (
  <svg className="wave" viewBox="0 0 640 240" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      <linearGradient id="team-wave" gradientUnits="userSpaceOnUse" x1="165" x2="645">
        <stop stopColor="var(--accent)" stopOpacity="0" />
        <stop offset=".37" stopColor="var(--accent)" stopOpacity=".24" />
        <stop offset=".64" stopColor="var(--accent)" stopOpacity=".68" />
        <stop offset=".72" stopColor="var(--accent)" />
        <stop offset=".86" stopColor="var(--accent)" />
        <stop offset="1" stopColor="var(--accent)" />
      </linearGradient>
    </defs>
    <g fill="none" stroke="url(#team-wave)" strokeWidth=".8">
      {Array.from({ length: 41 }, (_, i) => (
        <path key={i} d={`M130 178 C220 178 262 ${54 + 4 * i} 358 ${54 + 4 * i}
          C420 ${54 + 4 * i} 450 ${128 + i} 487 156
          C520 ${181 - i} 545 ${178 - i} 572 144
          C606 ${101 + 1.25 * i} 628 ${-36 + 4.8 * i} 694 ${-120 + 7 * i}`} />
      ))}
    </g>
  </svg>
)

export function Hero() {
  const { team } = useHub()
  return (
    <section className="card hero">
      {teamWave}
      <div className="hero-copy">
        <p className="over">
          <UsersRound size={17} />
          {team ? 'Моя команда' : 'Мои команды'}
        </p>
        <h2>{team?.name || 'Первая команда'}</h2>
        {team ? (
          <div className="members">
            <div>
              {team.members.slice(0, 4).map((m) => (
                <UserAvatar key={m.telegramId} id={m.telegramId} name={m.name}
                  scope={'/api/teams/' + team.id + '/members/' + m.telegramId + '/avatar'} />
              ))}
            </div>
            <RollingValue text={count(team.membersCount, ['участник', 'участника', 'участников'])}/>
          </div>
        ) : (
          <p className="muted">Создай команду или присоединись по приглашению.</p>
        )}
        <Link prefetch={false} className="accent-button" href={team ? '/teams/' + team.id + '?via=home' : '/teams'}>
          {team ? 'Управлять командой' : 'Добавить команду'}
          {team ? <ChevronRight size={17} /> : <Plus size={18} />}
        </Link>
      </div>
    </section>
  )
}
// Keep the dialog mounted when switching to a team with a different subscription list.
function useSubscriptionDialog() {
  const [product, setProduct] = useState('')
  const source = useRef<HTMLButtonElement>(null)
  const id = useId()
  return {
    trigger: (productId: string) => ({
      'aria-haspopup': 'dialog' as const,
      'aria-controls': product === productId ? id : undefined,
      onClick: (event: React.MouseEvent<HTMLButtonElement>) => {
        source.current = event.currentTarget
        setProduct(productId)
      },
    }),
    dialog: <Dialog open={!!product} onOpenChange={open => { if (!open) setProduct('') }}>
      <DialogContent id={id} onOpenAutoFocus={expandCard} className="subscription-modal" aria-describedby={undefined}
        onCloseAutoFocus={event => {
          if (!source.current?.isConnected) return
          event.preventDefault()
          source.current.focus({ preventScroll: true })
        }}>
        <DialogTitle>Управление подпиской</DialogTitle>
        {product && <SubscriptionInfo id={product} />}
      </DialogContent>
    </Dialog>,
  }
}

function SubscriptionCard({ subscription: s, trigger, label }: {
  subscription: Subscription; trigger: ReturnType<typeof useSubscriptionDialog>['trigger']; label?: string
}) {
  return (
      <button {...trigger(s.productId)} id={label ? undefined : 'subscription-' + s.productId}
        className={label ? 'secondary-button' : 'row subscription-row'}>
        {label || (
          <>
            <ProductIcon id={s.productId} />
            <span className="grow">
              <strong>{s.productName}</strong>
              {s.renewalDeclined && <small>Без продления</small>}
              {s.renewalPending && <small>Продление на проверке</small>}
              {!s.expiresAt && s.productId === 'propresenter' && <small>Потоки и устройства</small>}
            </span>
            <StatusBadge subscription={s} />
            <ChevronRight className="end" size={18} />
            <SubscriptionTerm subscription={s} />
          </>
        )}
      </button>
  )
}
const calendar = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
function amount(value: number | null, symbol: string) {
  return value == null ? '' : value.toLocaleString('ru-RU', { minimumIntegerDigits: 1 }).replace(/^(\d)(\d{3})$/, '$1 $2') + ' ' + symbol
}

export function Upcoming() {
  const { team, openCart, busyProducts } = useHub()
  const cart = useCartChange(team?.id)
  const [details, show] = useState(false)
  const list = activeSubscriptions(team?.subscriptions ?? [])
  const next = list[0]
  const due = list.filter(s => s.end === next.end)
  const { rub, usdt, opens, devices, available } = renewalSummary(due)
  const prop = next?.productId === 'propresenter'
  const combined = due.length > 1
  const separate = combined && due.some(s => s.productId === 'propresenter')
  const label = combined ? 'итого к продлению' : prop
    ? devices > 1 ? 'за ' + count(devices, ['устройство','устройства','устройств']) + ' в год' : 'за устройство в год'
    : 'за год'
  const blocked = due.find(s => s.renewalDeclined || s.renewalPending)
  const inCart = due.some(s => team?.cart.some(i => i.product === s.productId))
  const otherItems = team?.cart.some(i => !due.some(s => s.productId === i.product))
  const busy = cart.isPending || !!busyProducts.length
  async function prepareCart() {
    if (!team || busy) return
    try {
      for (const s of due) {
        if (!team.cart.some(i => i.product === s.productId)) await cart.mutateAsync({ product: s.productId })
      }
      openCart()
    } catch { /* useCartChange reports the error. */ }
  }
  const action = !next || team?.viewerRole !== 'owner' ? null
    : blocked ? <small>{blocked.renewalPending ? 'На проверке' : 'Продление отменено'}</small>
    : separate ? <small>Отдельные счета</small>
    : !opens ? <small>{prop ? 'Сбор не открыт' : 'Пока недоступно'}</small>
    : !available ? <small>С {calendar.format(opens)}</small>
    : (combined || inCart) && !prop
      ? <button className="accent-button" disabled={busy} onClick={otherItems ? openCart : prepareCart}>{otherItems ? 'К корзине' : 'Продлить'}</button>
      : <FlowButton entry={prop ? 'renew' : 'pay'} product={next.productId} teamId={team.id}
          label="Продлить" disabled={busy} trigger={<button className="accent-button">Продлить</button>} />
  return (
    <section className="card panel upcoming">
      <h2><CalendarClock />Ближайшее продление</h2>
      {next ? <>
        <div className="renew-grid">
          <div className="renew-names"><ProductIcon id={next.productId} />{due.map(s => s.productName).join(', ')}</div>
          <span>{amount(usdt, 'USDT')}</span>
          <b>{next.daysLeft ? count(next.daysLeft, ['день','дня','дней']) : 'Сегодня'}</b>
          <b>{amount(rub, '₽')}</b>
          <small>До {calendar.format(Date.parse(next.end))}</small>
          <small>{rub != null || usdt != null ? label : prop ? 'Выбор устройств' : ''}</small>
        </div>
        <TermBar days={next.daysLeft} />
        <div className="renew-actions">
          <button className="secondary-button" aria-haspopup="dialog" onClick={() => show(true)}>Подробнее</button>
          {action}
        </div>
        <Dialog open={details} onOpenChange={show}>
          <DialogContent className="subscription-modal" aria-describedby={undefined}>
            <DialogTitle>Состав продления</DialogTitle>
            <p>{team?.name} · до {calendar.format(Date.parse(next.end))}</p>
            {due.map(s => <div key={s.productId} className="stack">
              <strong>{s.productName}</strong>
              {s.quote?.map(row => <p key={row.flow ?? 'base'}>
                {row.flow && 'Поток №' + row.flow + ' · '}
                {row.quantity ? row.quantity + ' × ' + [amount(row.rub == null ? null : row.rub / row.quantity,'₽'),
                  amount(row.usdt == null ? null : row.usdt / row.quantity,'USDT')].filter(Boolean).join(' / ') : 'Выберите устройства при оформлении'}
              </p>)}
              {!s.quote?.length && <p>Точную стоимость уточни в разделе подписок.</p>}
              {(separate || blocked) && team?.viewerRole === 'owner' && !s.renewalPending && !s.renewalDeclined && renewalSummary([s]).available &&
                (team.cart.some(i => i.product === s.productId)
                  ? <button className="secondary-button" onClick={() => { show(false); openCart() }}>К корзине</button>
                  : <FlowButton entry={s.productId === 'propresenter' ? 'renew' : 'pay'} product={s.productId} teamId={team.id} label="Продлить" />)}
            </div>)}
            {(rub != null || usdt != null) && <strong>Итого за год · {[amount(rub,'₽'),amount(usdt,'USDT')].filter(Boolean).join(' / ')}</strong>}
            <p className="muted">Списание не произойдёт автоматически. Способ оплаты выбирается при оформлении.</p>
            {opens && !available ? <p>Доступно с {calendar.format(opens)} по UTC</p> : null}
            {separate && <p>Устройства ProPresenter оплачиваются отдельно от остальных сервисов.</p>}
          </DialogContent>
        </Dialog>
      </> : (
        <div className="dashboard-empty">
          <RenewalArt />
          <h3>Продлений пока нет</h3>
          <p>Здесь появится дата следующего платежа.</p>
        </div>
      )}
    </section>
  )
}
export function Subscriptions({ limit }: { limit?: number }) {
  const { team } = useHub()
  const { trigger, dialog } = useSubscriptionDialog()
  const list = limit ? activeSubscriptions(team?.subscriptions ?? []) : team?.subscriptions || []
  const remaining = limit ? list.length - limit : 0
  return (
    <section className="card panel">
      <div className="between">
        <h2>
          <Layers3 />
          Подписки
        </h2>
        {!!list.length && <Link prefetch={false} className="textlink" href={limit ? '/subscriptions' : '/catalog'}>
          {limit ? 'Все подписки' : 'Каталог'}
          <ChevronRight size={15} />
        </Link>}
      </div>
      {list.length ? (
        <div className="rows">
          {list.slice(0, limit).map((s) => (
            <SubscriptionCard trigger={trigger} key={s.productId} subscription={s} />
          ))}
          {remaining > 0 && <Link prefetch={false} className="textlink more-subs" href="/subscriptions">
            И ещё {count(remaining, ['подписка','подписки','подписок'])}
          </Link>}
        </div>
      ) : (
        <div className="dashboard-empty">
          <SubscriptionArt />
          <h3>Пока нет подписок</h3>
          <p>Выбери подписку для своей команды.</p>
          <Link prefetch={false} className="accent-button" href="/catalog">
            Открыть каталог
          </Link>
        </div>
      )}
      {!limit && team && !list.some((s) => s.productId === 'propresenter') && (
        <SubscriptionCard
          trigger={trigger} subscription={{
            productId: 'propresenter',
            productName: 'ProPresenter',
            status: 'none',
            expiresAt: null,
            daysLeft: null,
            flowNumber: null,
          }}
        />
      )}
      {dialog}
    </section>
  )
}
