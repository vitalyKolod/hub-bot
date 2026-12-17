import { WebError } from './client.js'

const cabinet = ['/', '/teams', '/subscriptions', '/news', '/library', '/catalog', '/payments', '/support', '/guide', '/learning', 'community']
const crm = ['/admin', '/admin/users', '/admin/teams', '/admin/subscriptions', '/admin/payments',
  '/admin/streams', '/admin/requests', '/admin/yandex', '/admin/review', '/admin/support', '/admin/library', '/admin/news', '/admin/lessons', '/admin/logs']

// Only presentation is configurable. Locked entries stay in the list and keep their access checks.
export function parseSidebar(rows: unknown, admin: boolean) {
  const remaining = new Set(admin ? crm : cabinet)
  if (!Array.isArray(rows) || rows.length > remaining.size * 2) throw new WebError('Проверь состав меню')
  const result = rows.map((row, i) => {
    if (typeof row?.label !== 'string' || !row.label.trim() || row.label.length > 40)
      throw new WebError('Введи название до 40 символов')
    if (row.path === '') {
      if (!rows[i + 1]?.path) throw new WebError('Под каждым подзаголовком нужен раздел')
    } else if (!remaining.delete(row.path)) throw new WebError('Проверь разделы меню')
    return { path: row.path as string, label: row.label.trim() as string }
  })
  if (remaining.size) throw new WebError('В меню должны остаться все разделы')
  return result
}
