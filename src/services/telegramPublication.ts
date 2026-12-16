import { InputFile, type Api } from 'grammy'
import { setTimeout as pause } from 'node:timers/promises'
import type { MessageNode, Photo, Publication } from '../../web/lib/announcement.js'

export function telegramParts(content: Publication, title: string, update: boolean) {
  const photos: Photo[] = []
  function render(node: MessageNode): string {
    if (typeof node === 'string') return node
    if (node.tag === 'photo') {
      photos.push(node)
      return '\n'
    }
    const inner = node.children.map(render).join('')
    if (node.tag === 'a') return inner + ' (' + node.href + ')'
    if (node.tag === 'li') return '\n• ' + inner
    if (['br', 'div', 'ul', 'ol', 'blockquote'].includes(node.tag)) return '\n' + inner + '\n'
    return inner
  }
  const text = content.order.map(part => {
    if (part === 'cover' && content.cover) photos.push(content.cover)
    if (part === 'title') return (content.label || (update ? 'Что нового в ХАБе' : 'Важная информация')) + '\n' + title
    if (part === 'message') return content.message.map(render).join('').trim()
    return ''
  }).filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n')
  const messages = text.match(/[\s\S]{1,4000}/gu) || []
  const keyboard = content.buttons.map(button => [{ text: button.label, url: button.href }])
  return { messages, keyboard, photos }
}

export async function deliverPublication(api: Pick<Api, 'sendMessage' | 'sendDocument'>,
  recipients: number[], parts: ReturnType<typeof telegramParts>) {
  let delivered = 0
  const unique = new Set(recipients)
  for (const id of unique) {
    try {
      for (const [i, message] of parts.messages.entries()) {
        await api.sendMessage(id, message, {
          link_preview_options: { is_disabled: true },
          ...(i === parts.messages.length - 1 && parts.keyboard.length && { reply_markup: { inline_keyboard: parts.keyboard } }),
        })
        await pause(40)
      }
      for (const photo of parts.photos) {
        const bytes = Buffer.from(photo.src.slice(photo.src.indexOf(',') + 1), 'base64')
        const ext = photo.src.slice(11, photo.src.indexOf(';'))
        await api.sendDocument(id, new InputFile(bytes, 'hub.' + ext), { caption: photo.caption })
        await pause(40)
      }
      delivered++
    } catch {
      // A blocked bot or rejected attachment must not stop other recipients.
    }
  }
  return { delivered, failed: unique.size - delivered }
}
