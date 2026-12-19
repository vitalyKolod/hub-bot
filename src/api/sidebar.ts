import { canReadLogs, type AdminPermission, type ResolvedAdminAccess } from '../services/adminAccess.service.js'
import { WebError } from './client.js'

const cabinet = ['/', '/teams', '/subscriptions', '/news', '/forum', '/library', '/catalog', '/payments', '/support', '/guide', '/learning', 'community']
const sections: Record<string, AdminPermission> = {
  '/admin': 'overview.view', '/admin/users': 'users.view', '/admin/teams': 'teams.view',
  '/admin/subscriptions': 'subscriptions.view', '/admin/payments': 'payments.view',
  '/admin/streams': 'streams.view', '/admin/requests': 'requests.view', '/admin/yandex': 'yandex.manage',
  '/admin/review': 'review.manage', '/admin/support': 'support.view', '/admin/library': 'library.manage',
  '/admin/news': 'broadcasts.send', '/admin/guide': 'broadcasts.send', '/admin/lessons': 'tutorials.view',
}
export function crmPaths(access: ResolvedAdminAccess) {
  const paths = Object.keys(sections).filter(path => access.permissions.includes(sections[path]))
  if (canReadLogs(access)) paths.push('/admin/logs')
  return paths
}

export function parseSidebar(rows: unknown, admin: boolean, access?: ResolvedAdminAccess | null) {
  const remaining = new Set(admin ? (access ? crmPaths(access) : []) : cabinet)
  if (!Array.isArray(rows) || rows.length > remaining.size * 2) throw new WebError('Проверь состав меню')
  const result = rows.map((row, i) => {
    if (typeof row?.label !== 'string' || !row.label.trim() || row.label.length > 40)
      throw new WebError('Введи название до 40 символов')
    if (row.path === '') {
      if (!rows[i + 1]?.path) throw new WebError('Под каждым подзаголовком нужен раздел')
    } else if (!remaining.delete(row.path)) throw new WebError('Проверь разделы меню')
    if (row.hidden !== undefined && (typeof row.hidden !== 'boolean' || !row.path))
      throw new WebError('Проверь видимость раздела')
    return { path: row.path as string, label: row.label.trim() as string, ...(row.hidden && { hidden: true }) }
  })
  // Clients opened before the guide editor shipped still send their original menu.
  // sidebarGroups merges new links into saved layouts on the next page load.
  if (admin) remaining.delete('/admin/guide')
  if (remaining.size) throw new WebError('В меню должны остаться все разделы')
  return result
}
