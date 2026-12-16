import { UserAvatar } from './user-avatar'
import { Inbox } from './inbox'
import { ArrowLeft } from 'lucide-react'
import { usePathname } from 'next/navigation'
import { ProductIcon } from './subscription-card'
import Link from 'next/link'
import {
  UsersRound,
  ChevronRight,
  ArrowUpRight,
  CalendarClock,
  Plus,
  Layers3,
  Mail,
  Radio,
  Headphones,
  BookOpen,
} from 'lucide-react'
import { useHub, date, count } from '@/lib/data'
import type { Subscription } from '@/lib/types'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { StatusBadge } from './status-badge'
import { SubscriptionInfo } from './product-info'
import { TeamSelect, CartLink } from './app-shell'
export function Heading({
  title,
  back,
  tools = true,
  children,
}: {
  title: string
  back?: [string, string]
  tools?: boolean
  children?: React.ReactNode
}) {
  return (
    <header className="page-heading">
      <BackLink key={back?.[0]} custom={back} />
      <div className="heading">
        <h1>{title}</h1>
        <div className="tools">
          {tools && <TeamSelect />}
          <div className="desktop-tools toolbar">
            <Inbox />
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
            : ['/guide', '/payments', '/profile', '/library', '/learning', '/subscriptions', '/teams', '/catalog', '/support'].includes(path)
              ? ['/', 'На главную']
              : null)
  return back ? (
    <Link className="backlink" href={back[0]}>
      <ArrowLeft size={17} />
      {back[1]}
    </Link>
  ) : null
}
function Wave() {
  return (
    <svg className="wave" viewBox="0 0 640 300" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id="fire" x1="0" x2="1" y1="0" y2=".3">
          <stop stopColor="#ff6500" stopOpacity="0" />
          <stop offset=".46" stopColor="#ff6100" />
          <stop offset=".77" stopColor="#ffb053" />
          <stop offset="1" stopColor="#ff4900" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#fire)" strokeWidth="1.15">
        {Array.from({ length: 64 }, (_, i) => (
          <path
            key={i}
            d={`M-20 ${200 + i * 2.7} C210 ${325 - i * 4.2} 245 ${-86 + i * 7.7} 410 ${145 + i * 1.5} S575 ${20 + i * 4.6} 700 ${-130 + i * 4.3}`}
          />
        ))}
      </g>
    </svg>
  )
}
export function Hero() {
  const { team } = useHub()
  return (
    <section className="card hero">
      <Wave />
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
            {count(team.membersCount, ['участник', 'участника', 'участников'])}
          </div>
        ) : (
          <p className="muted">Создай команду или присоединись по приглашению.</p>
        )}
        <Link className="accent-button" href={team ? '/teams/' + team.id : '/teams'}>
          {team ? 'Управлять командой' : 'Добавить команду'}
          {team ? <ChevronRight size={17} /> : <Plus size={18} />}
        </Link>
      </div>
    </section>
  )
}
function SubscriptionCard({ subscription: s, label }: { subscription: Subscription; label?: string }) {
  const { team } = useHub()
  return (
    <Dialog key={team?.id}>
      <DialogTrigger id={label ? undefined : 'subscription-' + s.productId} className={label ? 'secondary-button' : 'row subscription-row'}>
        {label || (
          <>
            <ProductIcon id={s.productId} />
            <span className="grow">
              <strong>{s.productName}</strong>
              {s.expiresAt ? (
                <small>До {date(s.expiresAt)}</small>
              ) : (
                s.productId === 'propresenter' && <small>Потоки и устройства</small>
              )}
            </span>
            <StatusBadge subscription={s} />
            <ChevronRight className="end" size={18} />
          </>
        )}
      </DialogTrigger>
      <DialogContent className="subscription-modal" aria-describedby={undefined}>
        <DialogTitle>{s.productName}</DialogTitle>
        <SubscriptionInfo id={s.productId} />
      </DialogContent>
    </Dialog>
  )
}
export function Upcoming() {
  const { team } = useHub()
  const next = team?.subscriptions
    .filter((s) => s.status === 'active' && s.expiresAt)
    .sort((a, b) => a.daysLeft! - b.daysLeft!)[0]
  return (
    <section className="card panel upcoming">
      <h2>
        <CalendarClock />
        Ближайшее продление
      </h2>
      {next ? (
        <>
          <strong className="mini-mark">
            <ProductIcon id={next.productId} />
            {next.productName}
          </strong>
          <div className="expires">
            <span>{count(next.daysLeft!, ['день', 'дня', 'дней'])}</span>
            <small>до {date(next.expiresAt)}</small>
          </div>
          <SubscriptionCard
            subscription={next}
            label={next.daysLeft! <= 14 && team?.viewerRole === 'owner' ? 'Продлить подписку' : 'Подробнее'}
          />
        </>
      ) : (
        <>
          <p className="muted">Пока нет подписок с датой продления</p>
          <Link className="secondary-button" href="/catalog">
            Открыть каталог
          </Link>
        </>
      )}
    </section>
  )
}
export function Subscriptions({ limit }: { limit?: number }) {
  const { team } = useHub()
  const list = team?.subscriptions || []
  return (
    <section className="card panel">
      <div className="between">
        <h2>
          <Layers3 />
          Подписки
        </h2>
        <Link className="textlink" href={limit ? '/subscriptions' : '/catalog'}>
          {limit ? 'Все подписки' : 'Каталог'}
          <ChevronRight size={15} />
        </Link>
      </div>
      {list.length ? (
        <div className="rows">
          {list.slice(0, limit).map((s) => (
            <SubscriptionCard key={s.productId} subscription={s} />
          ))}
        </div>
      ) : (
        <div className="empty-subs">
          <p>Подписок пока нет</p>
          <Link className="secondary-button" href="/catalog">
            Открыть каталог
          </Link>
        </div>
      )}
      {!limit && team && !list.some((s) => s.productId === 'propresenter') && (
        <SubscriptionCard
          subscription={{
            productId: 'propresenter',
            productName: 'ProPresenter',
            status: 'none',
            expiresAt: null,
            daysLeft: null,
            flowNumber: null,
          }}
        />
      )}
    </section>
  )
}
export function QuickLinks() {
  const {
    me: { communityUrl: community },
  } = useHub()
  return (
    <section className="card panel">
      <h2>Быстрый доступ</h2>
      <div className="rows">
        {(
          [
            ['/catalog/yandex_360', 'Яндекс 360', Mail],
            ['/guide', 'Инструкции', BookOpen],
            [community, 'ХАБ Комьюнити', Radio],
            ['/support', 'Поддержка', Headphones],
          ] as const
        ).map(([url, label, Icon]) => (
          <Link className="row" href={url} key={url} target={url === community ? '_blank' : undefined}>
            {url.includes('yandex_360') ? (
              <span className="mini-mark">
                <ProductIcon id="yandex_360" />
              </span>
            ) : (
              <Icon className="muted" size={21} />
            )}
            <strong className="grow">{label}</strong>
            {url === community ? (
              <ArrowUpRight className="end" size={18} />
            ) : (
              <ChevronRight className="end" size={18} />
            )}
          </Link>
        ))}
      </div>
    </section>
  )
}
