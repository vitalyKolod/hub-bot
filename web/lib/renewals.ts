import type { Subscription } from './types'

const day = 86400000
export function activeSubscriptions(items: Subscription[], now = Date.now()) {
  return items.flatMap(s => {
    if (s.status !== 'active' || !s.expiresAt || Date.parse(s.expiresAt) <= now) return []
    const end = s.expiresAt.slice(0,10)
    return [{ ...s, expiresAt: s.expiresAt, end, daysLeft: Math.floor(Date.parse(end) / day) - Math.floor(now / day) }]
  }).sort((a,b) => a.end.localeCompare(b.end))
}

export function renewalSummary(items: Subscription[], now = Date.now()) {
  const lines = items.flatMap(item => item.quote?.length ? item.quote : [null])
  function total(currency: 'rub' | 'usdt') {
    if (!lines.length || lines.some(line => line?.[currency] == null)) return null
    return lines.reduce((sum,line) => sum + Math.round(line![currency]! * 100),0) / 100
  }
  const opens = lines.every(line => line?.opens) ? Math.max(...lines.map(line => Date.parse(line!.opens!))) : null
  return { available: opens != null && opens <= now, rub: total('rub'), usdt: total('usdt'), opens, devices: lines.reduce((n,line) => n + (line?.quantity || 0),0) }
}
