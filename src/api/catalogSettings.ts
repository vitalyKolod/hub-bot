import mongoose from 'mongoose'
import { TEAM_PRODUCT_IDS } from '../constants/admin-panel.js'
import { ProPresenterStreamModel } from '../models/ProPresenterStream.js'
import { adminUpdateStream } from '../services/adminPanel.service.js'
import { parseStreamPrice, refreshProductPrices, setDefaultStreamPrice, streamPrices } from '../services/productPrice.service.js'
import { WebError } from './client.js'

const Copy = mongoose.model('CatalogCopy', new mongoose.Schema({
  key: { type: String, unique: true, required: true },
  text: { type: String, required: true },
  author: Number,
}, { timestamps: true }))

export function validDocument(text: string) {
  return /^# [^\n]+/.test(text) && text.includes('\n## ') &&
    text.split('\n## ').slice(1).every(part => /^\S[^\n]*\n\n\S/.test(part.trim()))
}

export async function saveCopy(key: string, value: unknown, author: number) {
  const document = key === 'about' || key === 'privacy'
  if (!document && !TEAM_PRODUCT_IDS.some(id => id === key)) throw new WebError('Неизвестный продукт')
  const text = typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : ''
  if (!text || text.length > (document ? 100000 : 1000)) throw new WebError('Проверь длину текста')
  if (document && !validDocument(text)) throw new WebError('Нужны заголовок # и разделы ## с текстом через пустую строку')
  await Copy.updateOne({ key }, { $set: { text, author } }, { upsert: true })
  return text
}

export async function documentText(key: string) {
  return (await Copy.findOne({ key }).lean())?.text ?? null
}

export async function descriptions() {
  const records = await Copy.find({ key: { $in: TEAM_PRODUCT_IDS } }).lean()
  return new Map(records.map(row => [row.key, row.text]))
}

export async function presenterRates() {
  const [streams] = await Promise.all([
    ProPresenterStreamModel.find({}, 'flowNumber renewalUsd status').sort({ flowNumber: 1 }).lean(),
    refreshProductPrices(),
  ])
  return {
    ...streamPrices(),
    streams: streams.map(s => ({ flow: s.flowNumber, closed: s.status === 'closed', usd: streamPrices(s).renewalUsd })),
  }
}

export async function saveRate(body: { field?: string; value?: string; flow?: number }) {
  const field = body?.field
  if (field !== 'connectionUsd' && field !== 'renewalUsd') throw new WebError('Проверь тариф')
  let usd: number
  try { usd = parseStreamPrice(String(body.value ?? '')) }
  catch { throw new WebError('Введи цену в долларах, например 45 или 45,50') }
  if (body.flow === undefined) await setDefaultStreamPrice(field, usd)
  else {
    if (field !== 'renewalUsd' || !Number.isSafeInteger(body.flow) || body.flow <= 0) throw new WebError('Проверь поток')
    if (!await adminUpdateStream(body.flow, { renewalUsd: usd })) throw new WebError('Поток не найден', 404)
  }
  return presenterRates()
}
