'use client'
import { GraduationCap, LibraryBig } from 'lucide-react'
import { Heading } from './dashboard'
import { useAction, useData, useHub } from '@/lib/data'

export function FeaturePreview({ feature }: { feature: 'library' | 'learning' }) {
  const { me } = useHub()
  const library = feature === 'library'
  const Icon = library ? LibraryBig : GraduationCap
  const vote = me.featureVotes?.[feature]
  const totals = useData<Record<string, number>>('/api/admin/feature-votes', 60000, !!me.permissions.length)
  const action = useAction()
  return <main className="page">
    <Heading title={library ? 'Библиотека контента' : 'Обучение'} tools={false} />
    <article className="card panel feature-preview">
      <Icon size={34} />
      <h2>Раздел находится в разработке</h2>
      {library ? <>
        <p>Здесь соберём весь контент из твоих подписок. Всё как в чатах Telegram, только в одном месте.</p>
        <strong>Что можно будет делать</strong>
        <ul>
          <li>Просматривать доступный контент для экранов.</li>
          <li>Отправлять волонтёрам запросы на загрузку паков.</li>
          <li>Сохранять паки в избранное с телефона.</li>
          <li>Скачивать контент с компьютера.</li>
        </ul>
      </> : <>
        <p>Здесь ты сможешь записаться на индивидуальную консультацию по организации медиаслужения в твоей церкви.</p>
        <p>В видеоуроках разберём функции программ, с которыми ты работаешь.</p>
      </>}
      <div className="feature-poll">
        <strong>Было бы полезно?</strong>
        {[true, false].map(value => <button key={String(value)} aria-pressed={vote === value}
          aria-label={value ? 'Да' : 'Нет'} disabled={action.isPending}
          onClick={() => vote !== value && action.mutate({ path: '/api/me/vote', body: { feature, vote: value } })}>
          {value ? '👍' : '👎'}
        </button>)}
      </div>
      <small aria-live="polite">{action.isPending ? 'Сохраняем…' : vote !== undefined && 'Спасибо! Голос можно изменить.'}</small>
      {!!me.permissions.length && totals.data && <small className="admin-totals">Все голоса · За {totals.data[feature + 'Yes'] ?? 0} · Против {totals.data[feature + 'No'] ?? 0}</small>}
    </article>
  </main>
}
