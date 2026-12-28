type Group = [string, string[]]
const video = ['FullHD', '4K', 'Double Wide', 'Triple Wide']
const screens = ['FullHD', '4K', 'Ultrawide']
export const unavailableReason = 'Запрошенное вами качество недоступно для скачивания в оригинальной подписке на этот пак.'

const options: Record<string, Group[]> = {
  '': [['', ['FullHD', '4K', 'ProRes']]],
  storyloops: [['', ['FullHD', '4K', 'ProRes']]],
  sunday_screens: [['H.264', screens], ['ProRes', screens], ['Кадры', ['4K JPEG']]],
  procontent: [['H.265', video], ['H.264', video]],
  cmg: [
    ['Видео', ['FullHD', '4K', 'HD 1280×720', 'SD 800×600', 'Triple Wide 3840×960', 'Triple Wide 3840×720', 'Tall Rotate 90°']],
    ['Изображения', ['16:9', '16:3', '4:3', '4:1', '1:1', '4K', 'Tall Rotate 90°']],
  ],
}

export function formatGroups(product: string): Group[] {
  return Object.hasOwn(options, product) ? options[product] : [['', ['FullHD', '4K']]]
}

export function formatName(group: string, value: string) {
  return group ? group + ' · ' + value : value
}

export function allowedFormats(product: string) {
  return formatGroups(product).flatMap(([group, values]) => values.map(value => formatName(group, value)))
}

export function needsRequest(selected: string[], available?: string[]) {
  return !available || selected.some(value => !available.includes(value))
}

export type Availability = { formats?: string[]; unavailable?: string[] }

export function requestedOnly(values: string[], pack?: Availability) {
  return values.filter(value => !pack?.formats?.includes(value) && !pack?.unavailable?.includes(value))
}

export function resolution(values: string[], pack: Availability) {
  if (requestedOnly(values, pack).length) return 'working'
  return values.length && values.every(value => pack.unavailable?.includes(value)) ? 'declined' : 'done'
}

export function packAvailability(pack: { formats?: string[] | null; unavailable?: string[]; product?: string | null; links: { label?: string | null }[] }) {
  const labels = pack.links.map(link => link.label?.trim().toLowerCase())
  const formats = pack.formats ?? allowedFormats(pack.product ?? '').filter(value => labels.includes(value.toLowerCase()))
  return { formats, unavailable: pack.unavailable ?? [] }
}

// A resolution can be available in multiple codecs. Keep the exact variants in PackQualities.
export function qualityLabel(format: string) {
  const value = format.split(' · ').at(-1) ?? format
  if (value === 'FullHD') return 'Full HD'
  if (value === '4K JPEG') return '4K'
  return value.replace(/ (?:\d+×\d+|90°)$/, '')
}

export function packQualities(formats: string[] = []) {
  const labels = new Set(formats.map(qualityLabel))
  const first = ['Full HD', '4K'].filter(label => labels.delete(label))
  return [...first, ...labels]
}
