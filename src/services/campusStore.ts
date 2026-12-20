import mongoose from 'mongoose'
import { randomUUID } from 'node:crypto'
import { check, emptyCampus, live, validateCapacity, type Campus, type Order, total } from './campus.js'
import { ProPresenterDeviceModel } from '../models/ProPresenterDevice.js'
import { ProPresenterStreamModel } from '../models/ProPresenterStream.js'
import { TeamModel } from '../models/Team.js'
import { getAdminAccess } from './adminAccess.service.js'

const store = () => mongoose.connection.db!.collection<Campus>('campus')
export async function readCampus(flow: number) {
  check(Number.isSafeInteger(flow) && flow > 0, 'Проверь номер потока')
  const c = await store().findOne({ _id: flow }) || emptyCampus(flow)
  for (const o of c.orders) if (o.status === 'reserved' && (o.until || 0) <= Date.now()) {
    o.status = 'cancelled'
    o.reason = 'Резерв истёк'
  }
  return c
}
export async function saveCampus(c: Campus, by: number, team: string, action: string, details = '') {
  validateCapacity(c, Date.now())
  c.history.push({ at: Date.now(), by, team, action, details })
  // One compare-and-swap covers the entire capacity, invoice and assignment change.
  const result = await store().replaceOne({ _id: c._id, version: c.version },
    { ...c, version: c.version + 1 }, { upsert: c.version === 0 }).catch(e => {
      if (e.code !== 11000) throw e
      return null
    })
  check(result?.modifiedCount || result?.upsertedCount, 'Данные изменились. Открой Campus заново')
  c.version++
}
export async function campusAccess(flow: number, team: string, uid: number, admin: boolean) {
  const [c, stream, access] = await Promise.all([readCampus(flow), ProPresenterStreamModel.findOne({ flowNumber: flow }),
    admin ? getAdminAccess(uid) : null])
  check(stream, 'Поток не найден')
  const superuser = access?.role === 'superadmin' && access.permissions.includes('subscriptions.edit')
  const manager = superuser || (!!access?.permissions.includes('streams.edit') && c.managers.includes(uid))
  const billing = superuser || (manager && c.billing.includes(uid))
  if (admin) check(manager, 'Нет доступа к этому потоку')
  check(admin || team, 'Выбери команду')
  check(!team || /^[a-f0-9]{24}$/.test(team), 'Проверь команду')
  const group = team ? await TeamModel.findById(team) : null
  const devices = team ? await ProPresenterDeviceModel.find({ teamId: team, flowNumber: flow, status: 'active' }) : []
  const sub = group?.subscriptions.get('propresenter')
  const linked = Number(sub?.meta?.flowNumber) === flow && sub?.status === 'active'
  const current = !!(linked && +(sub?.expiresAt || stream.expiresAt || 0) > Date.now()) ||
    devices.some(d => d.paidThrough && +d.paidThrough > Date.now())
  if (team) {
    check(group && (manager || group.ownerId === uid || group.members.some(m => m.telegramId === uid && m.status === 'active')), 'Команда недоступна')
    check(linked || devices.length || c.rights.some(r => r.team === team) || c.orders.some(o => o.team === team), 'Команда не входит в поток')
  }
  const owner = !admin && group?.ownerId === uid
  return { c, stream, group, owner, manager, billing, superuser, devices, current }
}
export async function campusTeams(c: Campus) {
  const ids = await ProPresenterDeviceModel.distinct('teamId', { flowNumber: c._id, status: 'active' })
  return TeamModel.find({ $or: [
    { 'subscriptions.propresenter.meta.flowNumber': c._id, 'subscriptions.propresenter.status': 'active' },
    { _id: { $in: [...ids, ...c.orders.map(o => o.team), ...c.rights.map(r => r.team)].filter(id => /^[a-f0-9]{24}$/.test(id)) } },
  ] }).select('name').sort({ name: 1 })
}
export async function campusFlows(team: string) {
  if (!mongoose.connection.db) return []
  return store().distinct('_id', { 'rights.team': team })
}
export async function hasCampusHistory(flow: number) {
  if (!mongoose.connection.db) return false
  return !!await store().findOne({ _id: flow }, { projection: { _id: 1 } })
}
export function attach(c: Campus, team: string, id: string, device: string, available: string[], now: number) {
  const r = c.rights.find(r => r.id === id && r.team === team && live(r, now))
  check(r && (r.product === 'bible' || r.product === 'presenter'), 'Лицензия недоступна')
  check(!device || available.includes(device), 'Выбери устройство своей команды')
  if (device && r.product === 'presenter')
    check(!c.rights.some(other => other.product === 'presenter' && other.device === device && other.id !== r.id && live(other, now)), 'Уже назначено')
  r.device = device || undefined
}
export function registerEditor(c: Campus, team: string, name: string, external: string, space: string, right: string, now: number) {
  check(name && name.length <= 60 && external && external.length <= 80 && space.length <= 80, 'Укажи название и идентификатор')
  const seat = c.rights.find(r => r.team === team && r.id === right && r.product === 'cloud' && live(r, now))
  check(!right || (seat && space), 'Выбери место и укажи облачное пространство')
  check(!c.editors.some(d => d.external === external && d.team === team), 'Устройство уже зарегистрировано')
  const id = randomUUID()
  if (seat) {
    check(!seat.device, 'Сначала освободи место')
    seat.device = id
  }
  c.editors.push({ id, name, external, team, space, right })
}
export function detach(c: Campus, team: string, id: string) {
  c.editors = c.editors.filter(d => d.team !== team || d.id !== id)
  for (const r of c.rights) if (r.team === team && r.device === id) delete r.device
}
export type CampusBill = { flow: number; order: string; cents: number; title: string }
export function bill(flow: number, o: Order): CampusBill {
  return { flow, order: o.id, title: o.lines.map(l => l.title + ' × ' + l.units).join(', '),
    cents: total(o.lines) }
}
export async function paymentStage(b: CampusBill, team: string, uid: number, payment: string, stage: 'checking' | 'paid' | 'reserved', attempts = 3): Promise<void> {
  const c = await readCampus(b.flow)
  const o = c.orders.find(o => o.id === b.order && o.team === team)
  check(o && bill(b.flow, o).cents === b.cents, 'Проверь счёт Campus')
  if (o.payment === payment && (o.status === stage || (stage === 'paid' && o.status === 'active'))) return
  if (stage === 'checking') {
    check(o.status === 'reserved' && (o.until || 0) > Date.now(), 'Резерв истёк или чек уже отправлен')
    check(await TeamModel.exists({ _id: team, ownerId: uid }), 'Нет доступа к оплате')
    o.payment = payment
  } else {
    check(o.payment === payment && o.status === 'checking', 'Оплата уже обработана')
    if (stage === 'reserved') delete o.payment
  }
  o.status = stage
  try { await saveCampus(c, uid, team, stage, payment) }
  catch (error) {
    if (attempts > 1 && error instanceof Error && error.message.startsWith('Данные изменились'))
      return await paymentStage(b, team, uid, payment, stage, attempts - 1)
    throw error
  }
}
export function confirmSeats(c: Campus, team: string, count: number, end: number, now: number) {
  check(Number.isSafeInteger(count) && count > 0 && count <= 20 && end > now, 'Проверь количество и срок')
  for (let i = 0; i < count; i++) c.rights.push({
    id: randomUUID(), team, title: 'Presenter', product: 'presenter', cents: 0,
    order: 'manual', units: 1, start: now, end, source: 'Подтверждено вручную',
  })
  validateCapacity(c, now)
}

// Keep existing devices as the source for dates paid through the legacy renewal flow.
// Never infer a new paid seat from an imported computer.
export async function syncCampusDates(flow: number, ids: (string | null | undefined)[], previous: Date, next: Date, by: number) {
  if (!mongoose.connection.db || !ids.length) return
  const c = await readCampus(flow)
  const affected = c.rights.filter(r => r.product === 'presenter' && r.device && ids.includes(r.device) && r.end === +previous)
  if (!affected.length) return
  for (const right of affected) right.end = +next
  await saveCampus(c, by, '', 'renewal', JSON.stringify({ ids, previous, next }))
}
export async function releaseCampusDevice(flow: number, team: string, id: string, by: number) {
  if (!mongoose.connection.db) return
  const c = await readCampus(flow)
  if (!c.rights.some(r => r.team === team && r.device === id)) return
  detach(c, team, id)
  await saveCampus(c, by, team, 'release', id)
}
