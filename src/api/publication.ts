import type { MessageNode, Part, Photo, Publication, StorySlide } from '../../web/lib/announcement.js'
import { WebError } from './client.js'

function check(ok: unknown, message = 'Проверь содержимое публикации'): asserts ok {
  if (!ok) throw new WebError(message)
}
function link(value: unknown) {
  check(typeof value === 'string' && value.length <= 2048 && /^https?:\/\//i.test(value), 'Нужна ссылка с https:// или http://')
  const url = URL.canParse(value) && new URL(value)
  check(url && !url.username && !url.password, 'Некорректная ссылка')
  return value
}
function record(value: unknown): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
}
export function parsePublication(value: unknown, guide = false): { content: Publication; text: string } {
  record(value)
  const { order, message, cover, buttons } = value
  check(Array.isArray(order) && order.length === 4 && ['cover','title','message','buttons'].every(k => order.includes(k)))
  check(Array.isArray(buttons) && buttons.length <= 10, 'Можно добавить до 10 кнопок')
  let images = 0, nodes = 0, plain = ''
  function photo(item: unknown): Photo {
    record(item)
    const { src, caption } = item
    check(++images <= 12 && typeof caption === 'string' && caption.length <= 180, 'До 12 изображений, подписи до 180 символов')
    if (guide && typeof src === 'string' && /^\/guides\/[a-z0-9-]+\.png$/.test(src)) return { src, caption }
    check(typeof src === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/.test(src), 'Проверь формат изображения')
    const bytes = Buffer.from(src.slice(src.indexOf(',')+1), 'base64')
    const type = src.slice(11,src.indexOf(';'))
    const header = bytes.subarray(0,12).toString('latin1')
    check(bytes.length > 12 && (type === 'png' ? header.startsWith('\x89PNG\r\n\x1a\n')
      : type === 'jpeg' ? header.startsWith('\xff\xd8\xff')
      : type === 'gif' ? /^GIF8[79]a/.test(header)
      : header.startsWith('RIFF') && header.endsWith('WEBP')), 'Повреждённое изображение')
    return { src, caption }
  }
  function parse(list: unknown, depth = 0): MessageNode[] {
    check(Array.isArray(list) && depth < 24)
    return list.map((item): MessageNode => {
      check(++nodes <= 2000, 'Слишком много фрагментов в сообщении')
      if (typeof item === 'string') {
        plain += item
        return item
      }
      record(item)
      const tag = item.tag
      if (tag === 'photo') {
        plain += ' '
        return { tag, ...photo(item) }
      }
      check(typeof tag === 'string' && ['b','i','u','s','code','blockquote','ul','ol','li','div','br','a'].includes(tag))
      if (['br','li','div','blockquote'].includes(tag)) plain += '\n'
      const children = parse(item.children, depth+1)
      check(tag !== 'br' || !children.length)
      return { tag, children, ...(tag === 'a' ? { href: link(item.href) } : {}) } as MessageNode
    })
  }
  if (value.label !== undefined)
    check(typeof value.label === 'string' && value.label.trim() && value.label.length <= 60 && !/[\r\n]/.test(value.label), 'Проверь подпись публикации')
  const content: Publication = {
    ...(typeof value.label === 'string' && { label: value.label.trim() }),
    order: order as Part[], message: parse(message),
    ...(cover ? { cover: photo(cover) } : {}),
    buttons: buttons.map(item => {
      record(item)
      check(typeof item.label === 'string' && item.label.trim() && item.label.length <= 60, 'Проверь название кнопки')
      return { label: item.label.trim(), href: link(item.href) }
    }),
  }
  if (value.stories !== undefined) {
    const slides = value.stories
    check(!guide && !cover && !buttons.length && Array.isArray(slides) && slides.length && slides.length <= 12, 'В истории от 1 до 12 экранов')
    content.stories = slides.map((slide): StorySlide => {
      record(slide)
      const { title, text, scene, seconds, src } = slide
      check(typeof title === 'string' && title.trim() && title.length <= 70 && typeof text === 'string' && text.length <= 260, 'Проверь текст экрана')
      check(typeof seconds === 'number' && Number.isFinite(seconds) &&
        (scene === 'video' ? seconds > 0 : seconds >= 3 && seconds <= 30),
        scene === 'video' ? 'Проверь длительность видео' : 'Выбери время от 3 до 30 секунд')
      const base = { title: title.trim(), text: text.trim(), seconds }
      if (scene === 'photo') return { ...base, scene, src: photo({ src, caption: '' }).src }
      if (scene === 'video') {
        check(typeof src === 'string', 'Добавь видео')
        if (src.startsWith('https://')) return { ...base, scene, src: link(src) }
        check(/^data:video\/mp4;base64,[A-Za-z0-9+/]+={0,2}$/.test(src) &&
          Buffer.from(src.slice(22, 46), 'base64').toString('ascii', 4, 8) === 'ftyp', 'Выбери видео MP4')
        return { ...base, scene, src }
      }
      check(scene === 'filter' || scene === 'preview' || scene === 'save' || scene === 'request' || scene === 'text')
      return { ...base, scene }
    })
    const first = content.stories[0]
    plain = (first.text || first.title).replaceAll('**', '') || first.title
    content.message = [plain]
  }
  const text = plain.trim()
  check(text && text.length <= 6000, 'Добавь текст до 6000 символов')
  return { content, text: text.replace(/\s+/g,' ').slice(0, guide ? 6000 : 240) }
}
