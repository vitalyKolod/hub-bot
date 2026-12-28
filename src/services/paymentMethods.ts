import mongoose from 'mongoose'
import { randomBytes } from 'node:crypto'

export type MethodKind = 'mir' | 'mastercard' | 'sbp' | 'crypto'
type Method = {
  zoom?: number
  icon?: string
  id: string
  kind: MethodKind
  name: string
  details: string
  receiver: string
}
type Settings = { _id: string; revision: number; items: Method[]; updatedBy?: number }
export const SettingsModel = mongoose.model<Settings>(
  'PaymentMethods',
  new mongoose.Schema<Settings>(
    {
      _id: String,
      revision: Number,
      updatedBy: Number,
      items: [
        new mongoose.Schema(
          {
            id: String,
            kind: String,
            name: String,
            icon: String,
            zoom: Number,
            details: String,
            receiver: String,
          },
          { _id: false },
        ),
      ],
    },
    { timestamps: true },
  ),
)

async function defaults(): Promise<Settings> {
  const { config } = await import('../config.js')
  const { card, sbp } = config.RUB_PAYMENT
  const holder = 'KIRILL FLAMBERG'
  const banks = ['tbank', 'ozon', 'alfa']
  return {
    _id: 'checkout',
    revision: 0,
    items: [
      ...Object.entries(card.mir).map(([name, details], i) => ({
        id: banks[i],
        kind: 'mir' as const,
        name,
        details,
        receiver: holder,
      })),
      { id: 'mastercard', kind: 'mastercard', name: 'Mastercard', details: card.mastercard, receiver: holder },
      ...sbp.banks.map((name, i) => ({
        id: banks[i],
        kind: 'sbp' as const,
        name,
        details: sbp.phone,
        receiver: config.PAYMENT_RECEIVER_NAME,
      })),
      ...[
        ['trc20', 'TRC20', config.PAYMENT_USDT],
        ['erc20', 'ERC20', config.PAYMENT_USDT_ERC20],
        ['ton', 'TON', config.PAYMENT_TON],
        ['bybit', 'Bybit', config.PAYMENT_BYBIT],
      ].map(([id, name, details]) => ({ id, name, details, kind: 'crypto' as const, receiver: '' })),
    ],
  }
}

export async function paymentMethods() {
  return (await SettingsModel.findById('checkout').lean()) ?? (await defaults())
}

export class MethodError extends Error {}

function field(value: unknown, limit: number) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\p{C}]/u.test(value))
    throw new MethodError('Проверь поля формы')
  return value.trim()
}

function bankKey(name: string) {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

export function changeMethods(current: Settings, body: Record<string, unknown>) {
  const { kind, id } = body
  if (kind !== 'mir' && kind !== 'mastercard' && kind !== 'sbp' && kind !== 'crypto')
    throw new MethodError('Выбери способ оплаты')
  const items = [...current.items]
  const index = items.findIndex((item) => item.kind === kind && item.id === id)
  if (body.revision !== current.revision || (id !== undefined && index < 0))
    throw new MethodError('Список изменился. Открой его заново.')
  if (body.remove === true && index >= 0) {
    if (items.length === 1) throw new MethodError('Оставь хотя бы один способ оплаты')
    items.splice(index, 1)
    return items
  }
  const zoom = body.zoom ?? 100
  if (typeof zoom !== 'number' || !Number.isInteger(zoom) || zoom < 75 || zoom > 200)
    throw new MethodError('Проверь масштаб логотипа')
  const icon = body.icon
  if (icon !== undefined && icon !== '') {
    if (
      typeof icon !== 'string' ||
      icon.length > 100_000 ||
      !/^data:image\/png;base64,[a-zA-Z0-9+/]+={0,2}$/.test(icon)
    )
      throw new MethodError('Нужна иконка PNG')
    const png = Buffer.from(icon.split(',')[1], 'base64')
    if (
      png.length < 33 ||
      png.toString('hex', 0, 16) !== '89504e470d0a1a0a0000000d49484452' ||
      png.readUInt32BE(16) !== 128 ||
      png.readUInt32BE(20) !== 128
    )
      throw new MethodError('Проверь размер иконки')
  }
  const name = field(body.name, 32)
  if (
    kind !== 'crypto' &&
    (!items[index] || bankKey(items[index].name) !== bankKey(name)) &&
    items.some((item) => item.kind === kind && bankKey(item.name) === bankKey(name)) &&
    (index >= 0 || body.addAnother !== true)
  )
    throw new MethodError('Этот банк уже добавлен. Выбери, какие реквизиты заменить.')
  const receiver = kind === 'crypto' ? '' : field(body.receiver, 64)
  let details = field(body.details, 128)
  if (kind === 'crypto') {
    if (!/^[a-zA-Z0-9._:-]{5,128}$/.test(details)) throw new MethodError('Проверь адрес или ID')
  } else if (kind === 'sbp') {
    const phone = details.replace(/[ ()-]/g, '')
    if (!/^(\+?7|8)\d{10}$/.test(phone)) throw new MethodError('Введи номер с +7 или 8 и ещё 10 цифр')
    details = '+7' + phone.slice(-10)
  } else {
    const digits = details.replace(/[ -]/g, '')
    if (!/^\d{16,19}$/.test(digits)) throw new MethodError('Введи от 16 до 19 цифр карты')
    details = digits.replace(/(\d{4})(?=\d)/g, '$1 ')
  }
  if (
    items.some(
      (item, i) =>
        i !== index &&
        item.kind === kind &&
        (kind === 'crypto'
          ? item.name.toLowerCase() === name.toLowerCase()
          : item.details.replace(/\D/g, '') === details.replace(/\D/g, '') &&
            (kind !== 'sbp' || bankKey(item.name) === bankKey(name))),
    )
  )
    throw new MethodError('Такая запись уже есть')
  items[index < 0 ? items.length : index] = {
    kind,
    ...(icon ? { icon, zoom } : {}),
    id: items[index]?.name === name ? items[index].id : randomBytes(8).toString('hex'),
    name,
    details,
    receiver,
  }
  return items
}

export async function saveMethod(body: Record<string, unknown>, uid: number) {
  const current = await paymentMethods()
  const items = changeMethods(current, body)
  try {
    const saved = await SettingsModel.findOneAndUpdate(
      { _id: 'checkout', revision: current.revision },
      { $set: { items, updatedBy: uid }, $inc: { revision: 1 } },
      { upsert: current.revision === 0, new: true },
    ).lean()
    if (saved) return saved
  } catch (error) {
    if ((error as { code?: number }).code !== 11000) throw error
  }
  throw new MethodError('Список изменился. Открой его заново.')
}
