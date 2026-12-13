export type ReceiptPayment = {
  id: string
  productName: string
  amount: number
  currency: string
  createdAt: string
  receipt: { type: 'photo' | 'document'; fileName: string | null; mimeType: string | null } | null
}

const formats = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  tif: 'image/tiff',
} as const
type Format = keyof typeof formats

function signature(header: string): Format | undefined {
  if (header.startsWith('\xff\xd8\xff')) return 'jpg'
  if (header.startsWith('\x89PNG\r\n\x1a\n')) return 'png'
  if (/^(?:\xef\xbb\xbf)?\s*%PDF-/.test(header)) return 'pdf'
  if (header.startsWith('RIFF') && header.slice(8, 12) === 'WEBP') return 'webp'
  if (/^GIF8[79]a/.test(header)) return 'gif'
  if (header.startsWith('BM')) return 'bmp'
  if (header.startsWith('II*\0') || header.startsWith('MM\0*')) return 'tif'
  if (header.slice(4, 8) === 'ftyp') {
    const brands = header.slice(8, 64)
    if (/avif|avis/.test(brands)) return 'avif'
    if (/heic|heix|hevc|hevx/.test(brands)) return 'heic'
    if (/mif1|msf1/.test(brands)) return 'heif'
  }
}

function fromMime(value?: string | null) {
  const mime = value?.split(';')[0].trim().toLowerCase()
  if (mime === 'image/jpg' || mime === 'image/pjpeg') return 'jpg'
  if (mime === 'application/x-pdf') return 'pdf'
  return (Object.keys(formats) as Format[]).find((key) => formats[key] === mime)
}

function fromName(value?: string | null): Format | undefined {
  const extension = value?.split('.').pop()?.toLowerCase()
  if (extension === 'jpeg' || extension === 'jfif' || extension === 'jpe') return 'jpg'
  if (extension === 'tiff') return 'tif'
  if (extension && Object.hasOwn(formats, extension)) return extension as Format
}

export function isReceiptUpload(file: File) {
  return file.type.startsWith('image/') || !!fromMime(file.type) || !!fromName(file.name)
}

function receiptName(payment: ReceiptPayment) {
  const product = payment.productName.replace(/[^\p{L}\p{N} ._()-]/gu, ' ').trim()
  const date = new Date(payment.createdAt).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })
  const currency = payment.currency === 'rub' ? 'руб' : payment.currency.toUpperCase()
  return `Чек ХАБ - ${product} - ${date} - ${payment.amount} ${currency} - ${payment.id.slice(-8)}`
}

export async function receiptFile(blob: Blob, payment: ReceiptPayment) {
  // The download can reach the browser with a generic or incorrect Content-Type.
  const header = String.fromCharCode(...new Uint8Array(await blob.slice(0, 1024).arrayBuffer()))
  if (!header || /^\s*(?:<!doctype|<html|\{)/i.test(header)) throw new Error('Вместо чека получен пустой ответ или ошибка')
  const { receipt } = payment
  const format =
    signature(header) ??
    fromMime(blob.type) ??
    fromMime(receipt?.mimeType) ??
    fromName(receipt?.fileName) ??
    (receipt?.type === 'photo' ? 'jpg' : undefined)
  return new File([blob], receiptName(payment) + '.' + (format ?? 'bin'), {
    type: format ? formats[format] : 'application/octet-stream',
  })
}
