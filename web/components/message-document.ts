import type { MessageNode, Photo } from '@/lib/announcement'

const aliases: Record<string, string> = { STRONG:'b', EM:'i', STRIKE:'s', P:'div' }
export function serialize(root: HTMLElement): MessageNode[] {
  return Array.from(root.childNodes).flatMap<MessageNode>(node => {
    if (node.nodeType === Node.TEXT_NODE) return [node.textContent || '']
    if (!(node instanceof HTMLElement)) return []
    if (node.classList.contains('letter-photo')) {
      const img = node.querySelector('img')
      if (!img) return []
      return [{ tag:'photo', src:img.getAttribute('src') || '', caption:node.querySelector('input')?.value || '' }]
    }
    const children = serialize(node)
    const tag = aliases[node.tagName] || node.tagName.toLowerCase()
    if (tag === 'a') return [{ tag, href:node.getAttribute('href') || '', children }]
    if (['b','i','u','s','code','blockquote','ul','ol','li','div','br'].includes(tag))
      return [{ tag, children } as MessageNode]
    return children
  })
}

export async function readPhoto(file: File): Promise<Photo> {
  if (!['image/jpeg','image/webp','image/gif','image/png'].includes(file.type) || file.size > 15_000_000)
    throw Error('Выбери PNG, JPG, WebP или GIF до 15 МБ')
  const src = await new Promise<string>((resolve,reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(Error('Не удалось прочитать изображение'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = src
  await image.decode()
  if (file.type === 'image/gif' || (src.length < 380000 && image.width <= 1600))
    return {src, caption:''}
  const canvas = document.createElement('canvas')
  const scale = Math.min(1,1600/Math.max(image.width,image.height))
  canvas.width = Math.max(1, Math.round(image.width*scale))
  canvas.height = Math.max(1, Math.round(image.height*scale))
  const context = canvas.getContext('2d')
  if (!context) throw Error('Не удалось обработать фото')
  context.drawImage(image,0,0,canvas.width,canvas.height)
  return { src:canvas.toDataURL('image/webp',.84), caption:'' }
}

export function photoElement(photo: Photo) {
  const group = document.createElement('span')
  group.className = 'letter-photo'
  group.contentEditable = 'false'
  const img = new Image()
  img.src = photo.src
  img.alt = 'Изображение'
  const caption = document.createElement('input')
  caption.placeholder = 'Добавить подпись'
  caption.setAttribute('aria-label','Подпись к фото')
  caption.value = photo.caption
  caption.maxLength = 180
  caption.onkeydown = e => {
    if (e.key === 'Enter') { e.preventDefault(); afterPhoto(group) }
  }
  group.append(img,caption)
  return group
}

export function selectRange(node: HTMLElement, range: Range) {
  node.focus({preventScroll:true})
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
}
export function afterPhoto(photo: HTMLElement) {
  const editor = photo.closest<HTMLElement>('[contenteditable=true]')
  if (!editor) return
  const r = document.createRange()
  if (!photo.nextSibling || (photo.nextSibling instanceof HTMLElement && photo.nextSibling.classList.contains('letter-photo')))
    photo.after(document.createElement('br'))
  r.setStartAfter(photo)
  r.collapse(true)
  selectRange(editor,r)
}
export function keepBreak(photo: HTMLElement) {
  if (photo.previousSibling?.textContent && photo.nextSibling?.textContent) photo.before(document.createElement('br'))
}

export function dropPosition(editor: HTMLElement, x: number, y: number, guide: HTMLElement) {
  const box = editor.getBoundingClientRect()
  const media = Array.from(editor.querySelectorAll('.letter-photo')).find(el => {
    const rect = el.getBoundingClientRect()
    return y >= rect.top-6 && y <= rect.bottom+6
  })
  const r = document.createRange()
  let left = box.left+12, top = y, width = box.width-28, height = 2
  if (media) {
    const rect = media.getBoundingClientRect()
    if (y < rect.top+rect.height/2) { r.setStartBefore(media); top = rect.top-5 }
    else { r.setStartAfter(media); top = rect.bottom+4 }
  } else {
    const px = Math.max(box.left+15, Math.min(x,box.right-18))
    const pos = document.caretPositionFromPoint?.(px,y)
    const point = pos ? null : document.caretRangeFromPoint?.(px,y)
    const node = pos?.offsetNode ?? point?.startContainer
    if (node && editor.contains(node)) r.setStart(node,pos?.offset ?? point!.startOffset)
    else r.setStart(editor,y<box.top+box.height/2 ? 0 : editor.childNodes.length)
    r.collapse(true)
    const rect = r.getBoundingClientRect()
    if (rect.height) { left=rect.left; top=rect.top; height=rect.height; width=2 }
  }
  r.collapse(true)
  const origin = guide.offsetParent?.getBoundingClientRect()
  Object.assign(guide.style, { left:left-(origin?.left || 0)+'px', top:Math.max(box.top,Math.min(top,box.bottom-height))-(origin?.top || 0)+'px', width:width+'px', height:height+'px' })
  guide.hidden=false
  return r
}

export function restoreMessage(node: MessageNode): Node {
  if (typeof node === 'string') return document.createTextNode(node)
  if (node.tag === 'photo') return photoElement(node)
  const element = document.createElement(node.tag)
  if (node.tag === 'a' && node.href) element.setAttribute('href', node.href)
  element.append(...node.children.map(restoreMessage))
  return element
}
