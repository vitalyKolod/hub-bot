import { randomUUID } from 'node:crypto'
import { campusPrices, packagePrice } from './productPrice.service.js'

export { packages } from './productPrice.service.js'
export type Product = 'cloud' | 'storage' | 'bible' | 'presenter'
export type Line = { product: Product; title: string; units: number; cents: number; packagePrice?: true; previous?: string }
export type Order = {
  id: string; team: string; lines: Line[]; by: number; created: number; start: number; end: number
  status: 'waiting' | 'reserved' | 'checking' | 'paid' | 'active' | 'cancelled'
  until?: number; payment?: string; granted?: number; reason?: string
}
export type Right = {
  id: string; team: string; product: Product; title: string; units: number; cents: number
  order: string; start: number; end: number; device?: string; source?: string
}
export type Editor = { id: string; team: string; name: string; external: string; space?: string; right?: string }
export type Campus = {
  _id: number; version: number; capacity: 50 | 200; extra: number; supplierCents: number
  managers: number[]; billing: number[]; orders: Order[]; rights: Right[]; editors: Editor[]
  usage: Record<string, { gb: number; at: number; by: number }>
  history: { at: number; by: number; action: string; team: string; details: string }[]
}
export function emptyCampus(flow: number): Campus {
  return { _id: flow, version: 0, capacity: 50, extra: 0, supplierCents: 0, managers: [], billing: [],
    orders: [], rights: [], editors: [], usage: {}, history: [] }
}
export function check(value: unknown, why: string): asserts value {
  if (!value) throw new Error(why)
}
// Existing orders store cents per GB. New storage lines snapshot the entire package.
export const lineTotal = (line: Line) => line.packagePrice ? line.cents : line.cents * line.units
export const lineTitle = (line: Line) => line.product === 'storage'
  ? 'Хранилище · ' + line.units + ' ГБ' : line.title + ' × ' + line.units
export const total = (lines: Line[]) => lines.reduce((sum, line) => sum + lineTotal(line), 0)
export const live = (r: Right, now: number) => r.start <= now && (!r.end || r.end > now)
export const reserved = (o: Order, now: number) => o.status === 'checking' || o.status === 'paid' ||
  (o.status === 'reserved' && (o.until || 0) > now)
export function resources(c: Campus, product: Product, now: number, asOf = now) {
  const capacity = product === 'storage' ? c.capacity - 50 : product === 'cloud' ? c.extra + 2 : 20
  const used = c.rights.filter(r => r.product === product && live(r, now)).reduce((n, r) => n + r.units, 0)
  const held = c.orders.filter(o => reserved(o, asOf) && o.start <= now && (!o.end || o.end > now))
    .flatMap(o => o.lines).filter(l => l.product === product).reduce((n, l) => n + l.units, 0)
  return { capacity, used, held, free: capacity - used - held }
}
export function quota(c: Campus, team: string, now: number) {
  const rights = c.rights.filter(r => r.team === team && live(r, now))
  const count = (p: Product) => rights.filter(r => r.product === p).reduce((n, r) => n + r.units, 0)
  const base = count('presenter') * 2.5
  const extra = count('storage')
  const usage = c.usage[team]
  return { base, extra, limit: base + extra, usage, remaining: usage ? base + extra - usage.gb : null }
}
export function validateCapacity(c: Campus, now: number) {
  const boundaries = [now, ...c.orders.filter(o => reserved(o, now)).map(o => o.start), ...c.rights.map(r => r.start)]
  for (const at of new Set(boundaries.filter(t => t >= now))) {
    for (const p of ['presenter', 'cloud', 'storage'] as const) {
      // Paid and pending receipts keep their allocation until manually resolved.
      const current = resources(c, p, at, now)
      check(current.free >= 0, 'Недостаточно свободных ресурсов с учётом резервов')
    }
  }
}
export function offer(product: Product, units: number, title = '', cents = 0): Line {
  check(Number.isSafeInteger(units) && units > 0 && units <= 150, 'Проверь количество')
  if (product === 'storage') return { product, units, title: 'Хранилище', cents: packagePrice(units), packagePrice: true }
  if (product === 'presenter') check(units <= 20, 'В потоке не больше 20 мест')
  if (product === 'bible') check(title.length >= 2 && title.length <= 70 && !/синодаль/i.test(title), 'Синодальный перевод бесплатный. Укажи другое название')
  const names = { presenter: 'Presenter', cloud: 'Cloud Editor', bible: title }
  return { product, units, title: names[product], cents: product === 'cloud' ? campusPrices.cloud : cents }
}
export function reserve(c: Campus, o: Order, now: number) {
  check(o.status === 'waiting' && (!o.end || o.end > now), 'Заявка уже обработана или период завершён')
  check(o.lines.every(l => Number.isSafeInteger(l.cents) && l.cents > 0), 'Нет цены для счёта')
  const snapshot = { ...o }
  o.status = 'reserved'
  o.until = Math.min(now + 86400000, o.end || Infinity)
  try { validateCapacity(c, now) }
  catch (e) { Object.assign(o, snapshot); delete o.until; throw e }
}
export function request(c: Campus, team: string, by: number, lines: Line[], end: number, now: number, start = now) {
  check(lines.length && (end > start || (!end && lines.every(l => l.product === 'bible'))), 'Нет действующего периода')
  const o: Order = { id: randomUUID(), team, lines, by, created: now, start, end, status: 'waiting' }
  c.orders.push(o)
  if (lines.every(l => l.product !== 'bible' && l.product !== 'presenter')) {
    try { reserve(c, o, now) } catch { /* Wait for the supplier allocation. */ }
  }
  return o
}
export function grant(c: Campus, o: Order, now: number) {
  if (o.status === 'active') return
  check(o.status === 'paid' && o.payment && (!o.end || o.end > now), 'Нужны подтверждённая оплата и действующий срок')
  o.status = 'active'
  o.granted = now
  for (const l of o.lines) {
    for (let i = 0; i < (l.product === 'storage' ? 1 : l.units); i++) {
      const previous = c.rights.find(r => r.id === l.previous && r.team === o.team && r.product === l.product)
      if (previous) {
        check(previous.end === o.start, 'Период продления уже изменился')
        previous.end = o.end
        previous.order = o.id
        previous.cents = l.cents
        continue
      }
      const source = l.product === 'cloud' ? resources(c, 'cloud', now).used < 2 ? 'Campus' : 'Дополнительное' : undefined
      c.rights.push({ id: randomUUID(), team: o.team, order: o.id, title: l.title, product: l.product,
        units: l.product === 'storage' ? l.units : 1, cents: l.cents, start: o.start, end: o.end, source })
    }
  }
  validateCapacity(c, now)
}
export function renewalLines(c: Campus, team: string, selected: string[], end: number) {
  check(new Set(selected).size === selected.length, 'Повтор в списке продления')
  return selected.map(id => {
    const r = c.rights.find(r => r.id === id && r.team === team && r.end === end)
    check(r && (r.product === 'cloud' || r.product === 'storage'), 'Услуга недоступна для продления')
    check(!c.orders.some(o => o.status !== 'cancelled' && o.start === end && o.lines.some(l => l.previous === id)), 'Продление уже оформлено')
    return { ...offer(r.product, r.units), previous: id }
  })
}
