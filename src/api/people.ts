import { UserModel } from '../models/User.js'

export async function searchPeople(term: string, excluded: number[] = []) {
  if (!term) return { items: [] }
  const literal = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[её]/gi, '[её]')
  const regex = new RegExp(literal, 'i')
  const numeric = /^[1-9]\d{0,14}$/.test(term)
  const items = await UserModel.find({
    reg: 'done',
    telegramId: { $nin: excluded },
    $or: numeric ? [{ telegramId: Number(term) }] : [{ fio: regex }, { username: regex }],
  }).select('telegramId fio username -_id').limit(8).lean()
  return { items }
}
