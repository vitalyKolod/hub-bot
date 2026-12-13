'use client'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { useHub, useProducts, useAction, date } from '@/lib/data'
import { Heading } from '@/components/dashboard'
import { ProductIcon } from '@/components/subscription-card'
import { StatusBadge } from '@/components/status-badge'
import { price } from '@/components/product-card'
import { FlowButton } from '@/components/flow'
import { PageSkeleton, ErrorState } from '@/components/ui'
import { useToast } from '@/components/toast'
export default function ProductPage() {
  const { id } = useParams<{ id: string }>(),
    { team } = useHub(),
    products = useProducts(),
    toast = useToast()
  const add = useAction(() => toast('Добавлено в корзину')),
    chat = useAction<{ url: string }>()
  if (products.isLoading) return <PageSkeleton />
  const p = products.data?.find((p) => p.id === id)
  if (!p)
    return (
      <main className="page">
        <ErrorState message="Продукт недоступен" retry={products.refetch} />
      </main>
    )
  const sub = team?.subscriptions.find((s) => s.productId === id),
    active = sub?.status === 'active',
    inCart = team?.cart.some((i) => i.product === id)
  return (
    <main className="page">
      <Heading title={p.name} />
      <div className="grid2" key={team?.id}>
        <div className="card panel stack">
          <div className="between">
            <ProductIcon id={id} />
            {sub && <StatusBadge subscription={sub} />}
          </div>
          <p>
            {id === 'yandex_360' ? 'Управляй адресами и проверяй срок доступа к Яндекс 360.' : p.description}
          </p>
          {price(p) && (
            <h2>
              {price(p)} {p.priceRub && p.priceUsd ? ' / ' + p.priceUsd + ' $' : ''}
            </h2>
          )}
          {sub?.expiresAt && <p>Срок подписки до {date(sub.expiresAt)}</p>}
          <Link className="textlink" href="/catalog">
            Вернуться в каталог
          </Link>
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
                <FlowButton entry="team_propresenter" label="Потоки и устройства" teamId={team.id} />
              )}
              {team.viewerRole !== 'owner' ? (
                <p className="muted">Оплатить подписку может владелец команды.</p>
              ) : sub?.status === 'pending' ? (
                <Link href="/payments" className="textlink">
                  Платёж на проверке
                </Link>
              ) : id === 'propresenter' ? (
                <FlowButton
                  secondary
                  entry={active ? 'renew' : 'propresenter'}
                  label={active ? 'Продлить доступ' : 'Присоединиться к потоку'}
                  teamId={team.id}
                />
              ) : active && (sub.daysLeft || 0) > 14 ? (
                <p className="muted">Продление откроется за 14 дней до окончания подписки.</p>
              ) : inCart ? (
                <Link href="/cart" className="accent-button">
                  Перейти в корзину
                </Link>
              ) : (
                <>
                  <FlowButton
                    entry="pay"
                    product={id}
                    teamId={team.id}
                    label={active || sub?.status === 'expired' ? 'Продлить подписку' : 'Оплатить сразу'}
                  />
                  <button
                    className="secondary-button"
                    disabled={add.isPending}
                    onClick={() =>
                      add.mutate({ path: '/api/teams/' + team.id + '/cart', body: { product: id } })
                    }
                  >
                    В корзину
                  </button>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
