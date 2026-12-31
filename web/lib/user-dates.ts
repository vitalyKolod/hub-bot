const zone = { timeZone: 'Europe/Moscow' }
export const moscowDate = new Intl.DateTimeFormat('ru-RU', { ...zone, dateStyle: 'short', timeStyle: 'short' })
const clock = new Intl.DateTimeFormat('ru-RU', { ...zone, timeStyle: 'short' })
const iso = new Intl.DateTimeFormat('sv-SE', zone)
export const todayMsk = () => iso.format(new Date())

export function activityLabel(value: string, today = todayMsk()) {
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Нет данных'
  const days = (Date.parse(today) - Date.parse(iso.format(date))) / 86400000
  const label = ['Сегодня', 'Вчера', 'Позавчера'][days]
  return label ? label + ', ' + clock.format(date) : moscowDate.format(date)
}
