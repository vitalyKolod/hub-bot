'use client'
import { SubscriptionTerm } from './subscription-term'
import { DialogTitle } from './ui/dialog'
import { UsersRound, MessageCircle, Wallet, ExternalLink } from 'lucide-react'
import { TeamMark } from './team-mark'
import { Select, SelectContent, SelectItem, SelectTrigger } from './ui/select'
import { RenewalDecision } from './renewal-decision'
import Link from 'next/link'
import { useHub, useProducts, useAction } from '@/lib/data'
import { ProductIcon, tint } from '@/components/subscription-card'
import { StatusBadge } from '@/components/status-badge'
import { CatalogAmount, catalogPrice, CartAction, ProductPay } from '@/components/product-card'
import { FlowButton } from '@/components/flow'
import { ErrorState } from '@/components/ui'
const sources: Record<string, string> = {
  storyloops: 'https://storyloop.com/explore',
  sunday_screens: 'https://sundayscreens.com/worship-backgrounds',
  procontent: 'https://procontent.renewedvision.com/search',
  cmg: 'https://shop.churchmotiongraphics.com/packs/motion-extra-packs',
  cgs: 'https://www.churchgoods.studio/library',
  propresenter: 'https://www.renewedvision.com/propresenter',
  yandex_360: 'https://360.yandex.ru/business/',
}

function SourceLink({ href, children }: { href: string; children: string }) {
  return <a className="product-source" href={href} target="_blank" rel="noopener noreferrer">
    {children}<ExternalLink size={13} aria-hidden />
  </a>
}

function ProductDescription({ id, description }: { id: string; description: string }) {
  return <>
    <p>{id === 'yandex_360' ? 'Управляй адресами и проверяй срок доступа к Яндекс 360.' : description}</p>
    {sources[id] && (
      <div className="product-sources">
        <SourceLink href={sources[id]}>Официальный сайт</SourceLink>
        {id === 'propresenter' && (
          <SourceLink href="https://www.renewedvision.com/propresenter/download">Скачать программу</SourceLink>
        )}
      </div>
    )}
  </>
}

export function SubscriptionInfo({ id }: { id: string }) {
  const products = useProducts()
  return <>
    <SubscriptionTeam />
    <ProductInfo id={id} products={products} modal />
  </>
}

function SubscriptionTeam() {
  const { team, teams, select } = useHub()
  if (!team) return null
  const summary = <>
    <TeamMark name={team.name} owner={team.viewerRole === 'owner'} />
    <span><small>Команда</small>{team.name}</span>
  </>
  if (teams.length === 1) return <div className="subscription-team">{summary}</div>
  return <Select value={team.id} onValueChange={select}>
    <SelectTrigger aria-label={'Выбрать команду, ' + team.name} className="subscription-team">{summary}</SelectTrigger>
    <SelectContent position="popper" sideOffset={5} className="subscription-teams">
      {teams.map(t => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
    </SelectContent>
  </Select>
}
export function ProductInfo({ id, products, modal, closePreview }: { closePreview?: () => void; modal?: boolean; id: string; products: ReturnType<typeof useProducts> }) {
  const { team } = useHub()
  const chat = useAction<{ url: string }>()
  if (products.isLoading)
    return <div className="skeleton h-44" role="status" aria-label="Загрузка подписки" />
  const p = products.data?.find((p) => p.id === id)
  if (!p) return <ErrorState message="Продукт недоступен" retry={products.refetch} />
  const sub = team?.subscriptions.find((s) => s.productId === id),
    active = sub?.status === 'active'
  const amount = catalogPrice(p, sub)
  const pending = sub?.status === 'pending' || sub?.renewalPending
  const renewable = active && !pending && !sub.renewalDeclined && (id === 'propresenter' || (sub.daysLeft ?? Infinity) <= 14)
  const decision = team && active && !pending && (p.cartable || id === 'propresenter' || id === 'yandex_360')
    ? <RenewalDecision key={sub.expiresAt} team={team} sub={sub} /> : null
  const actions = (
    id === 'yandex_360' ? (
          <div className="renewal-actions"><FlowButton label="Мои адреса и доступ" entry="yandex360" />{decision}</div>
        ) : id === 'other' ? (
          <Link className="secondary-button" href="/support">
            Написать в поддержку
          </Link>
        ) : !team ? (
          <Link className="accent-button" href="/teams">
            Добавить команду
          </Link>
        ) : (
          <>
            {p.cartable &&
              active &&
              (chat.data && chat.variables?.path === '/api/teams/' + team.id + '/chat' ? (
                <a className="accent-button" href={chat.data.url} target="_blank" rel="noreferrer">
                  <ExternalLink size={18} />Вступить в чат Telegram
                </a>
              ) : (
                <button
                  className="accent-button"
                  disabled={chat.isPending}
                  onClick={() =>
                    chat.mutate({ path: '/api/teams/' + team.id + '/chat', body: { product: id } })
                  }
                >
                  <MessageCircle size={18} />{chat.isPending ? 'Получаем ссылку…' : 'Получить ссылку на чат'}
                </button>
              ))}
            {id === 'propresenter' && (
              <FlowButton entry="team_propresenter" label="Активация и управление устройствами" teamId={team.id} />
            )}
            {team.viewerRole !== 'owner' ? (
              <p className="muted">Управлять продлением может администратор команды.</p>
            ) : pending && !p.cartable ? (
              <Link href="/payments" className="secondary-button">Платёж на проверке</Link>
            ) : active ? (
              <>
                <div className="renewal-actions">
                  {(renewable || (pending && p.cartable)) && (id === 'propresenter'
                    ? <FlowButton entry="renew" label="Продлить доступ" teamId={team.id}
                        trigger={<button className="secondary-button"><Wallet size={19} />Продлить доступ</button>} />
                    : <ProductPay beforeCart={closePreview} product={p} sub={sub} />)}
                  {!renewable && !pending && !sub.renewalDeclined && <small>Продление откроется за 14 дней до окончания подписки.</small>}
                  {decision}
                </div>
                {!modal && !closePreview && renewable && p.cartable && <CartAction product={p} />}
              </>
            ) : id === 'propresenter' ? (
              <FlowButton secondary entry="propresenter" label={sub?.status === 'expired' ? 'Восстановить' : 'Присоединиться к потоку'} teamId={team.id} />
            ) : (
              <>
                <ProductPay beforeCart={closePreview} product={p} sub={sub} />
                {!modal && !closePreview && !pending && <CartAction product={p} />}
              </>
            )}
          </>
        )
  )
  if (closePreview) {
    const sale = p.cartable && !active && !pending && team?.viewerRole === 'owner'
    return <>
      <div className="preview-cover" style={{ backgroundImage: 'url(/covers/' + encodeURIComponent(id) + '.webp)' }} data-product={id} />
      <div className="preview-body">
        <ProductIcon id={id} />
        <div className="between">
          <DialogTitle>{p.name}</DialogTitle>
          {(sub || id === 'propresenter') && <StatusBadge subscription={sub ?? { status: 'none', daysLeft: null }} />}
        </div>
        <ProductDescription id={id} description={id === 'other' ? 'Другие продукты и помощь команды ХАБ.' : p.description} />
        {sub && <SubscriptionTerm subscription={sub} />}
        {sub?.renewalDeclined && <small>Продление отменено</small>}
        {team && <div className="preview-team"><UsersRound size={16} />{team.name}</div>}
        <div className={sale ? 'preview-bottom sale' : 'preview-bottom'}>
          {amount.rub != null && <div className="preview-price">
            {id === 'propresenter' && active && sub.renewalPrices?.length ? sub.renewalPrices.map(row =>
              <strong key={row.flow}>{row.flow && 'Поток №' + row.flow + ' · '}<CatalogAmount rub={Math.round(row.usd * 100)} usdt={row.usdt} /></strong>
            ) : <strong><CatalogAmount rub={amount.rub} usdt={amount.usdt} /></strong>}
            <small>{id === 'propresenter' ? (active && sub.renewalPrices?.length ? 'Продление' : 'Подключение') + ' за устройство в год' : 'в год'}</small>
          </div>}
          <div className="preview-actions">
            {actions}
            {(sale || (renewable && p.cartable)) && <CartAction compact={sale} product={p} />}
          </div>
        </div>
      </div>
    </>
  }
  return (
    <div className="grid2" key={team?.id}>
      <div className="card panel stack product-detail" style={tint(id)}>
        <div className={modal ? 'subscription-summary' : 'stack'}>
          <div className="between">
            <div className="subscription-name">
              <ProductIcon id={id} />
              {modal && <strong>{id === 'propresenter' ? 'ProPresenter' : p.name}</strong>}
            </div>
            {(sub || (team && (modal || id === 'propresenter'))) && (
              <StatusBadge subscription={sub ?? { status: 'none', daysLeft: null }} />
            )}
          </div>
          {sub && <SubscriptionTerm subscription={sub} />}
          {sub?.renewalDeclined && <small>Продление отменено</small>}
        </div>
        <ProductDescription id={id} description={p.description} />
        {id === 'propresenter' ? <>
          <small>{active && sub.renewalPrices?.length ? 'Продление' : 'Подключение'} за устройство в год</small>
          {active && sub.renewalPrices?.length ? sub.renewalPrices.map(row =>
            <h2 key={row.flow}>{row.flow && 'Поток №' + row.flow + ' · '}<CatalogAmount rub={Math.round(row.usd * 100)} usdt={row.usdt} /></h2>
          ) : amount.rub != null && <h2><CatalogAmount rub={amount.rub} usdt={amount.usdt} /></h2>}
        </> : amount.rub != null && (
          <h2><CatalogAmount rub={amount.rub} usdt={amount.usdt} /> в год</h2>
        )}
      </div>
      <div className="card panel stack">
        {!modal && <h2>Управление</h2>}
        {actions}
      </div>
    </div>
  )
}
