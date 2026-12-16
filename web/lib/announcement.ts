export type Photo = { src: string; caption: string }
export type Part = 'cover' | 'title' | 'message' | 'buttons'
export type MessageNode = string | ({ tag: 'photo' } & Photo) |
  { tag: 'b' | 'i' | 'u' | 's' | 'code' | 'blockquote' | 'ul' | 'ol' | 'li' | 'div' | 'br' | 'a'; children: MessageNode[]; href?: string }
export function announcementLabel(update: boolean) {
  return update ? 'Что нового в ХАБе' : 'Важная информация'
}
export type Publication = {
  label?: string
  order: Part[]
  message: MessageNode[]
  cover?: Photo
  buttons: { label: string; href: string }[]
}

export function linkAllowed(value: string) {
  try {
    const url = new URL(value)
    return /^https?:\/\//i.test(value) && !url.username && !url.password && value.length <= 2048
  } catch { return false }
}
