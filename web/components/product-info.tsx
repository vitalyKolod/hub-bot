'use client'
import Link from 'next/link'
import { useHub, useProducts, useAction, date } from '@/lib/data'
import { ProductIcon, tint } from '@/components/subscription-card'
import { StatusBadge } from '@/components/status-badge'
import { price, CartAction, ProductPay } from '@/components/product-card'
import { FlowButton } from '@/components/flow'
import { ErrorState } from '@/components/ui'
export function SubscriptionInfo({ id }: { id: string }) {
  const products = useProducts()
  return <ProductInfo id={id} products={products} />
}
export function ProductInfo({ id, products }: { id: string; products: ReturnType<typeof useProducts> }) {
  const { team } = useHub()
  const chat = useAction<{ url: string }>()
  if (products.isLoading)
    return <div className="skeleton h-44" role="status" aria-label="Загрузка подписки" />
  const p = products.data?.find((p) => p.id === id)
  if (!p) return <ErrorState message="Продукт недоступен" retry={products.refetch} />
  const sub = team?.subscriptions.find((s) => s.productId === id),
    active = sub?.status === 'active'
  return (
    <div className="grid2" key={team?.id}>
      <div className="card panel stack product-detail" style={tint(id)}>
        <div className="between">
          <ProductIcon id={id} />
          {(sub || (team && id === 'propresenter')) && (
            <StatusBadge subscription={sub ?? { status: 'none', daysLeft: null }} />
          )}
        </div>
        <p>
          {id === 'yandex_360' ? 'Управляй адресами и проверяй срок доступа к Яндекс 360.' : p.description}
        </p>
        {id === 'propresenter' ? <>
          <small>{active && sub.renewalPrices?.length ? 'Продление' : 'Подключение'} за устройство в год</small>
          {active && sub.renewalPrices?.length ? sub.renewalPrices.map(row =>
            <h2 key={row.flow}>{row.flow && 'Поток №' + row.flow + ' · '}{row.usd} $</h2>
          ) : <h2>{price(p, sub)}</h2>}
        </> : price(p, sub) && (
          <h2>
            {price(p, sub)} {p.priceRub && p.priceUsd ? ' / ' + p.priceUsd.toLocaleString('ru-RU') + ' $' : ''} в
            год
          </h2>
        )}
        {sub?.expiresAt && <p>Срок подписки до {date(sub.expiresAt)}</p>}
      </div>
      <div className="card panel stack">
        <h2>Управление</h2>
        {id === 'yandex_360' ? (
          <FlowButton label="Мои адреса и доступ" entry="yandex360" />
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
                  Вступить в чат Telegram
                </a>
              ) : (
                <button
                  className="secondary-button"
                  disabled={chat.isPending}
                  onClick={() =>
                    chat.mutate({ path: '/api/teams/' + team.id + '/chat', body: { product: id } })
                  }
                >
                  Получить ссылку на чат
                </button>
              ))}
            {id === 'propresenter' && (
              <FlowButton entry="team_propresenter" label="Устройства и чаты потоков" teamId={team.id} />
            )}
            {team.viewerRole !== 'owner' ? (
              <p className="muted">Оплатить подписку может администратор команды.</p>
            ) : !p.cartable && (sub?.status === 'pending' || sub?.renewalPending) ? (
              <Link href="/payments" className="textlink">
                Платёж на проверке
              </Link>
            ) : id === 'propresenter' ? (
              <FlowButton
                secondary
                entry={active ? 'renew' : 'propresenter'}
                label={active ? 'Продлить доступ' : sub?.status === 'expired' ? 'Восстановить' : 'Присоединиться к потоку'}
                teamId={team.id}
              />
            ) : active && !sub.renewalPending && (sub.daysLeft || 0) > 14 ? (
              <p className="muted">Продление откроется за 14 дней до окончания подписки.</p>
            ) : (
              <>
                <ProductPay product={p} sub={sub} />
                {sub?.status !== 'pending' && !sub?.renewalPending && <CartAction product={p} />}
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
