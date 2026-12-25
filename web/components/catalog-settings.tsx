'use client'

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileText, Pencil, Tag } from 'lucide-react'
import { post, useData, useHub, useProducts } from '@/lib/data'
import { Editable } from './admin-card'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'

type Rates = {
  connectionUsd: number
  renewalUsd: number
  streams: { flow: number; usd: number; closed: boolean }[]
}

function PresenterPrices() {
  const path = '/api/admin/presenter-rates'
  const { me } = useHub()
  const { data, isError, refetch } = useData<Rates>(path, 60000)
  const client = useQueryClient()
  const change = useMutation({
    mutationFn: (body: { value: string; field: 'connectionUsd' | 'renewalUsd'; flow?: number }) => post<Rates>(path, body),
    onSuccess: rates => {
      client.setQueryData([path], rates)
      void client.invalidateQueries({ queryKey: ['/api/products'] })
      void client.invalidateQueries({ predicate: q => String(q.queryKey[0]).startsWith('/api/teams') })
    },
  })
  if (isError) return <button className="textlink" onClick={() => refetch()}>Загрузить цены повторно</button>
  if (!data) return <p role="status">Загружаем цены…</p>
  function row(label: string, usd: number, field: 'connectionUsd' | 'renewalUsd', flow?: number) {
    return <dl key={flow ?? field} className="record-fields">
      <dt><Tag/>{label}</dt>
      <dd><Editable key={usd} label={label} value={usd.toLocaleString('ru-RU') + ' $ · ' + Math.round(usd * 100).toLocaleString('ru-RU') + ' ₽'}
        draftValue={String(usd)} busy={change.isPending}
        save={me.permissions.includes('streams.edit') ? value => change.mutate({ field, flow, value }) : undefined}/></dd>
    </dl>
  }
  return <div className="stack">
    <small>За устройство в год · 1 $ = 100 ₽</small>
    {row('Новый поток, $', data.connectionUsd, 'connectionUsd')}
    {row('Продление по умолчанию, $', data.renewalUsd, 'renewalUsd')}
    <details>
      <summary className="cursor-pointer">Продление по потокам · {data.streams.length}</summary>
      <p className="muted text-sm my-3">Индивидуальная цена заменяет общую. Начатый сбор сохраняет свою цену.</p>
      {data.streams.map(s => row('Поток №' + s.flow + (s.closed ? ' (закрыт)' : '') + ', $', s.usd, 'renewalUsd', s.flow))}
    </details>
    {change.error && <p role="alert">{change.error.message}</p>}
  </div>
}

export function SubscriptionSettings({ id }: { id: string }) {
  const { me } = useHub()
  const product = useProducts().data?.find(p => p.id === id)
  const client = useQueryClient()
  const change = useMutation({
    mutationFn: (text: string) => post<string>('/api/admin/copy/' + id, { text }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['/api/products'] }),
  })
  return <>
    {id === 'propresenter' && <PresenterPrices/>}
    {product && <dl className="record-fields">
      <dt><FileText/>Описание</dt>
      <dd className="min-w-0 wrap-anywhere"><Editable key={product.description} label="Описание" maxLength={1000} value={product.description}
        busy={change.isPending} save={me.permissions.includes('subscriptions.edit') ? text => change.mutate(text) : undefined}/></dd>
    </dl>}
    {change.error && <p role="alert">{change.error.message}</p>}
  </>
}

function DocumentForm({ id, close }: { id: 'about' | 'privacy'; close: () => void }) {
  const path = '/api/documents/' + id
  const client = useQueryClient()
  const [draft, setDraft] = useState<string>()
  const { data, isError, refetch } = useData<string | null>(path, 60000)
  const source = useQuery({
    queryKey: ['document-template', id],
    enabled: data === null,
    queryFn: async () => (id === 'about' ? await import('@/app/about/v1') : await import('@/app/privacy/v1')).default,
    staleTime: Infinity,
  })
  const change = useMutation({
    mutationFn: (text: string) => post<string>('/api/admin/copy/' + id, { text }),
    onSuccess: text => { client.setQueryData([path], text); close() },
  })
  if (isError) return <button onClick={() => refetch()}>Повторить загрузку</button>
  if (data === null && source.isError) return <button onClick={() => source.refetch()}>Повторить загрузку</button>
  const original = data ?? source.data
  if (!original) return <p role="status">Загружаем документ…</p>
  return <form className="stack" onSubmit={e => { e.preventDefault(); if (draft && !change.isPending) change.mutate(draft) }}>
    <small>Сохрани # перед названием и ## перед разделами. Изменения сразу появятся на сайте.</small>
    <textarea aria-label="Текст документа" className="w-full p-3 rounded-xl bg-neutral-900 text-sm leading-6 h-[48dvh]" maxLength={100000}
      disabled={!original || change.isPending} value={draft ?? original} onChange={e => setDraft(e.target.value)}/>
    {change.error && <p role="alert">{change.error.message}</p>}
    <button className="accent-button" disabled={!draft?.trim() || draft === original || change.isPending}>
      {change.isPending ? 'Сохраняем…' : 'Сохранить и опубликовать'}
    </button>
  </form>
}

export function DocumentEditor({ id }: { id: 'about' | 'privacy' }) {
  const [open, setOpen] = useState(false)
  const title = id === 'about' ? 'О сервисе' : 'Политика конфиденциальности'
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger className="secondary-button"><Pencil size={15}/>{title}</DialogTrigger>
    <DialogContent aria-describedby={undefined} className="max-h-[94dvh] overflow-auto">
      <DialogTitle>{title}</DialogTitle>
      {open && <DocumentForm id={id} close={() => setOpen(false)}/>}
    </DialogContent>
  </Dialog>
}
