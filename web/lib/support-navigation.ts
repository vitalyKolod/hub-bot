const root = '/admin/support/'
const ticket = /^[a-zA-Z0-9_-]+$/

// Keep a flat chain of ticket IDs so repeated visits don't nest encoded URLs.
export function supportNavigation(id: string, via: string | null) {
  const trail = via?.split('.').filter(part => ticket.test(part) && part !== id) ?? []
  const href = (target: string, parents: string[]) =>
    root + encodeURIComponent(target) + (parents.length ? '?via=' + parents.join('.') : '')
  const last = trail.at(-1)
  return {
    current: href(id, trail),
    older: (target: string) => href(target, [...trail, id]),
    back: last === 'payments' ? ['/admin/payments', 'К платежам']
      : last ? [href(last, trail.slice(0, -1)), 'К обращению'] : ['/admin/support', 'К обращениям'],
  }
}

export function recordParent(origin: string) {
  if (/^\/teams\/[a-f0-9]{24}$/.test(origin)) return origin
  if (/^\/admin\/review\?kind=(all|payment|stream|device|waitlist|yandex)&status=(all|pending|accepted|rejected)&page=\d+$/.test(origin)) return origin
  if (['/admin', '/admin/logs', '/admin/payments', '/admin/support'].includes(origin)) return origin
  return /^\/admin\/support\/[a-zA-Z0-9_-]+(?:\?via=[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9_-]+)*)?$/.test(origin)
    ? origin : ''
}
