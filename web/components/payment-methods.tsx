'use client'

import { useState } from 'react'
import { ArrowLeft, ChevronRight, CreditCard, Pencil, Plus, Trash2 } from 'lucide-react'
import { useAction, useData, useHub } from '@/lib/data'
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './ui/dialog'
import { Input } from './ui/input'
import { editSbp, formatSbp } from '@/lib/sbp-phone'
import { PaymentSymbol } from './checkout'

const path = '/api/admin/payment-methods'
const names = { mir: 'Мир', mastercard: 'Mastercard', sbp: 'СБП', crypto: 'Криптовалюта' }
type Kind = keyof typeof names
type Entry = {
  zoom?: number
  icon?: string
  kind: Kind
  id?: string
  name: string
  details: string
  receiver: string
}
type Settings = { revision: number; items: Entry[] }

export function PaymentMethods() {
  const { me } = useHub()
  if (!me.canEditPaymentMethods) return null
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button className="secondary-button">
          <CreditCard />
          Способы оплаты
        </button>
      </DialogTrigger>
      <DialogContent className="methods-panel" aria-describedby={undefined}>
        <MethodsList />
      </DialogContent>
    </Dialog>
  )
}

function bankKey(name: string) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

function MethodsList() {
  const { data, isError, refetch } = useData<Settings>(path, 30000)
  const [rubles, showRubles] = useState(false)
  const [kind, select] = useState<Kind>()
  const [draft, edit] = useState<Entry & { revision: number }>()
  const [converting, setConverting] = useState(false)
  const [imageError, setImageError] = useState('')
  const [destination, setDestination] = useState('')
  const [remove, confirm] = useState(false)
  const save = useAction(() => {
    edit(undefined)
    setDestination('')
    confirm(false)
  })
  const crypto = kind === 'crypto'
  const entries = data?.items.filter((item) => item.kind === kind)
  const noun = crypto ? 'сеть' : kind === 'sbp' ? 'номер' : 'карту'
  const original = entries?.find((item) => item.id === draft?.id)
  const matches =
    draft && !crypto && !remove && (!original || bankKey(original.name) !== bankKey(draft.name))
      ? (entries?.filter((item) => bankKey(item.name) === bankKey(draft.name)) ?? [])
      : []
  const replace = matches.find((item) => item.id === destination)
  const needsChoice = matches.length > 0 && !replace && destination !== 'new'
  const title = !kind
    ? rubles
      ? 'Рубли'
      : 'Способы оплаты'
    : !draft
      ? names[kind]
      : remove
        ? 'Удалить ' + noun + '?'
        : draft.id
          ? names[kind]
          : 'Добавить ' + noun
  const [dragging, setDragging] = useState(false)
  async function attach(file?: File) {
    if (!file || converting || save.isPending) return
    setConverting(true)
    setImageError('')
    try {
      const { methodIcon } = await import('@/lib/receipt-image')
      const icon = await methodIcon(file)
      edit((prev) => prev && { ...prev, icon, zoom: 100 })
    } catch {
      setImageError('Не удалось открыть картинку. Выбери изображение до 15 МБ.')
    } finally {
      setConverting(false)
    }
  }

  function back() {
    setDragging(false)
    save.reset()
    setImageError('')
    setDestination('')
    if (remove) confirm(false)
    else if (draft) edit(undefined)
    else if (kind) select(undefined)
    else showRubles(false)
  }
  function row(group: Kind) {
    const values = data!.items.filter((item) => item.kind === group)
    return (
      <button className="method-row" onClick={() => select(group)}>
        <PaymentSymbol kind={group === 'crypto' ? 'crypto_method' : group} />
        <span>
          <strong>{names[group]}</strong>
          <small>
            {group === 'crypto' && 'USDT · '}
            {values
              .map((item) => (item.name === names[group] ? '•••• ' + item.details.slice(-4) : item.name))
              .join(' · ') || 'Нет реквизитов'}
          </small>
        </span>
        <ChevronRight />
      </button>
    )
  }
  return (
    <>
      <div className="method-head">
        {(kind || rubles) && (
          <button aria-label="Назад" disabled={save.isPending || converting} onClick={back}>
            <ArrowLeft />
          </button>
        )}
        <DialogTitle>{title}</DialogTitle>
      </div>
      {!data ? (
        isError ? (
          <button onClick={() => refetch()}>Не удалось загрузить. Повторить</button>
        ) : (
          'Загружаем…'
        )
      ) : !kind ? (
        <section>
          {rubles ? (
            <>
              {row('mir')}
              {row('mastercard')}
              {row('sbp')}
            </>
          ) : (
            <>
              <button className="method-row" onClick={() => showRubles(true)}>
                <PaymentSymbol kind="rub_methods" />
                <span>
                  <strong>Рубли</strong>
                  <small>Мир · Mastercard · СБП</small>
                </span>
                <ChevronRight />
              </button>
              {row('crypto')}
            </>
          )}
        </section>
      ) : !draft ? (
        <>
          <section>
            {entries?.map((item) => (
              <button
                key={item.id}
                className="method-row"
                onClick={() =>
                  edit({
                    ...item,
                    details: kind === 'sbp' ? formatSbp(item.details) : item.details,
                    revision: data.revision,
                  })
                }
              >
                <PaymentSymbol kind={item.id || kind} icon={item.icon} zoom={item.zoom} />
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {crypto && item.details.length > 23
                      ? item.details.slice(0, 10) + '…' + item.details.slice(-8)
                      : kind === 'sbp'
                        ? formatSbp(item.details)
                        : crypto
                          ? item.details
                          : '•••• ' + item.details.slice(-4)}
                  </small>
                  {item.receiver && <small>{item.receiver}</small>}
                </span>
                <Pencil />
              </button>
            ))}
            {!entries?.length && <p>Пока нет реквизитов. Способ скрыт при оплате.</p>}
          </section>
          <button
            className="accent-button"
            onClick={() => edit({ kind, revision: data.revision, name: '', details: '', receiver: '' })}
          >
            <Plus />
            Добавить {noun}
          </button>
        </>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (needsChoice || converting || save.isPending) return
            const body = replace
              ? {
                  ...draft,
                  id: replace.id,
                  name: replace.name,
                  icon: draft.icon ?? replace.icon,
                  zoom: draft.icon === undefined ? replace.zoom : draft.zoom,
                }
              : { ...draft, remove, addAnother: destination === 'new' }
            save.mutate({ path, body })
          }}
        >
          {!remove && (
            <>
              <div
                className="method-image"
                data-dragging={dragging}
                onDragOver={(event) => {
                  event.preventDefault()
                  if (!event.dataTransfer.types.includes('Files') || converting || save.isPending) return
                  event.dataTransfer.dropEffect = 'copy'
                  setDragging(true)
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  setDragging(false)
                  void attach(event.dataTransfer.files[0])
                }}
              >
                <label>
                  <PaymentSymbol
                    kind={draft.id || (crypto ? 'crypto_method' : kind)}
                    icon={draft.icon}
                    zoom={draft.zoom}
                  />
                  <span>
                    {dragging
                      ? 'Отпусти картинку'
                      : converting
                        ? 'Обработка…'
                        : draft.icon
                          ? 'Заменить картинку'
                          : 'Загрузить картинку'}
                    {!dragging && !converting && <small>Или перетащи сюда</small>}
                  </span>
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/*,.heic,.heif,.tiff"
                    disabled={converting || save.isPending}
                    onChange={(event) => {
                      const file = event.target.files?.[0]
                      if (!file) return
                      event.target.value = ''
                      void attach(file)
                    }}
                  />
                </label>
                {draft.icon && (
                  <button
                    type="button"
                    aria-label="Убрать картинку"
                    disabled={converting || save.isPending}
                    onClick={() => edit({ ...draft, icon: '' })}
                  >
                    <Trash2 size={17} />
                  </button>
                )}
              </div>
              {draft.icon && (
                <label className="method-zoom">
                  Масштаб
                  <input
                    type="range"
                    min="75"
                    max="200"
                    value={draft.zoom ?? 100}
                    disabled={save.isPending || converting}
                    onChange={(event) => edit({ ...draft, zoom: Number(event.target.value) })}
                  />
                  <output>{draft.zoom ?? 100}%</output>
                </label>
              )}
              {imageError && <p role="alert">{imageError}</p>}
            </>
          )}
          {remove ? (
            <p>
              {original?.name} · {crypto ? original?.details : original?.details.slice(-4)}
              <br />
              Эти реквизиты исчезнут из списка при оплате.
            </p>
          ) : (
            (['name', 'details', 'receiver'] as const).map((key) => {
              if (crypto && key === 'receiver') return null
              const label =
                key === 'name'
                  ? crypto
                    ? 'Сеть или сервис'
                    : 'Банк'
                  : key === 'receiver'
                    ? 'Получатель'
                    : crypto
                      ? 'Адрес USDT или ID'
                      : kind === 'sbp'
                        ? 'Номер телефона'
                        : 'Номер карты'
              return (
                <label key={key}>
                  {label}
                  <Input
                    required
                    autoComplete="off"
                    disabled={save.isPending || converting}
                    inputMode={key !== 'details' || crypto ? 'text' : kind === 'sbp' ? 'tel' : 'numeric'}
                    maxLength={key === 'name' ? 32 : key === 'receiver' ? 64 : 128}
                    value={draft[key]}
                    onChange={(event) => {
                      const value =
                        kind === 'sbp' && key === 'details'
                          ? editSbp(
                              event.currentTarget,
                              draft.details,
                              (event.nativeEvent as InputEvent).inputType || '',
                            )
                          : event.target.value
                      if (key === 'name') setDestination('')
                      edit({ ...draft, [key]: value })
                    }}
                  />
                </label>
              )
            })
          )}
          {!!matches.length && (
            <fieldset className="bank-match" disabled={save.isPending}>
              <legend>{matches[0].name} уже добавлен</legend>
              {draft.id ? (
                <p>Чтобы заменить реквизиты этого банка, открой его в списке.</p>
              ) : (
                <>
                  <p>Заменить реквизиты или добавить ещё один {kind === 'sbp' ? 'номер' : 'вариант'}?</p>
                  {matches.map((item) => (
                    <label key={item.id}>
                      <input
                        type="radio"
                        name="destination"
                        checked={destination === item.id}
                        onChange={() => setDestination(item.id!)}
                      />
                      Заменить •••• {item.details.slice(-4)} · {item.receiver}
                    </label>
                  ))}
                  <label>
                    <input
                      type="radio"
                      name="destination"
                      checked={destination === 'new'}
                      onChange={() => setDestination('new')}
                    />
                    {kind === 'sbp' ? 'Добавить ещё один номер' : 'Добавить ещё одну карту'}
                  </label>
                </>
              )}
            </fieldset>
          )}
          {save.error && <p role="alert">{save.error.message}</p>}
          <footer>
            {remove ? (
              <button
                type="button"
                className="secondary-button"
                disabled={save.isPending || converting}
                onClick={back}
              >
                Отмена
              </button>
            ) : (
              draft.id && (
                <button
                  type="button"
                  className="method-delete"
                  disabled={save.isPending || converting}
                  onClick={() => {
                    save.reset()
                    confirm(true)
                  }}
                >
                  <Trash2 />
                  Удалить
                </button>
              )
            )}
            <button type="submit" className="accent-button" disabled={needsChoice || save.isPending || converting}>
              {save.isPending ? 'Сохраняем…' : remove ? 'Удалить' : replace ? 'Заменить реквизиты' : 'Сохранить'}
            </button>
          </footer>
        </form>
      )}
    </>
  )
}
