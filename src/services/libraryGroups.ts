import mongoose from 'mongoose'
import { getCartableProducts } from '../config/products.js'

export type LibraryGroup = {
  product: string
  name: string
  chat: string
  topics: { name: string; thread: string }[]
}

const settings = mongoose.model('LibrarySettings', new mongoose.Schema({
  _id: String,
  enabled: Boolean,
  groups: [{ _id: false, product: String, name: String, chat: String,
    topics: [{ _id: false, name: String, thread: String }] }],
}))

export async function libraryVisible() {
  return !!await settings.exists({ _id: 'visibility', enabled: true })
}

export async function setLibraryVisible(enabled: boolean) {
  await settings.updateOne({ _id: 'visibility' }, { $set: { enabled } }, { upsert: true })
}

export async function libraryGroups(): Promise<LibraryGroup[]> {
  const saved = await settings.findById('groups').lean()
  if (saved) return saved.groups as LibraryGroup[]
  return getCartableProducts().map(({ id, name, groupId }) => ({
    product: id, name, chat: groupId && groupId < 0 ? String(groupId) : '',
    topics: (id === 'cgs' ? ['Шаблоны PSD'] : ['Футажи', 'Шаблоны PSD']).map(name => ({ name, thread: '' })),
  }))
}

const text = (value: unknown) => typeof value === 'string' && !!value.trim() && value.length <= 60
const unique = (values: string[]) => new Set(values.filter(Boolean)).size === values.filter(Boolean).length
export async function saveGroups(groups: LibraryGroup[]) {
  if (!Array.isArray(groups) || groups.length > 30 || !groups.every(g =>
    g && text(g.name) && getCartableProducts().some(p => p.id === g.product) &&
    (g.chat === '' || (typeof g.chat === 'string' && /^-\d{1,16}$/.test(g.chat) && Number.isSafeInteger(Number(g.chat)))) &&
    Array.isArray(g.topics) && g.topics.length <= 40 &&
    g.topics.every(t => t && text(t.name) && typeof t.thread === 'string' && (!t.thread || /^[1-9]\d{0,9}$/.test(t.thread))) &&
    unique(g.topics.map(t => t.name.trim().toLowerCase())) && unique(g.topics.map(t => t.thread))) ||
    !unique(groups.map(g => g.chat)) || !unique(groups.map(g => g.product))) return false
  await settings.updateOne({ _id: 'groups' }, { $set: { groups } }, { upsert: true })
  return true
}
