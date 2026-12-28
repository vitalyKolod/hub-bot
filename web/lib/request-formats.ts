type Group = [string, string[]]
const video = ['FullHD', '4K', 'Double Wide', 'Triple Wide']
const screens = ['FullHD', '4K', 'Ultrawide']
const options: Record<string, Group[]> = {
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
