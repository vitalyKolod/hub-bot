import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'

const { receiptFile, isReceiptUpload } = createRequire(import.meta.url)('../web/lib/receipt-file.ts')
const payment = {
  id: '507f1f77bcf86cd799439011',
  amount: 1500,
  productName: 'Pro Presenter',
  createdAt: '2026-01-05T22:00:00Z',
  currency: 'rub',
  receipt: { type: 'document', fileName: 'ХАБ.bin', mimeType: 'application/octet-stream' },
}

test('receipt bytes override unreliable file types and produce a recognisable download name', async () => {
  for (const [prefix, extension, mime] of [
    ['\xff\xd8\xff\xe0', 'jpg', 'image/jpeg'],
    ['\x89PNG\r\n\x1a\n', 'png', 'image/png'],
    ['\xef\xbb\xbf  %PDF-1.7', 'pdf', 'application/pdf'],
    ['RIFF\0\0\0\0WEBP', 'webp', 'image/webp'],
    ['GIF89a', 'gif', 'image/gif'],
    ['BM', 'bmp', 'image/bmp'],
    ['II*\0', 'tif', 'image/tiff'],
    ['\0\0\0\x18ftypheic', 'heic', 'image/heic'],
    ['\0\0\0\x18ftypmif1', 'heif', 'image/heif'],
    ['\0\0\0\x18ftypavif', 'avif', 'image/avif'],
  ]) {
    const bytes = Buffer.from(prefix, 'latin1')
    const file = await receiptFile(new Blob([bytes], { type: 'image/png' }), payment)
    assert.equal(file.name, 'Чек ХАБ - Pro Presenter - 06.01.2026 - 1500 руб - 99439011.' + extension)
    assert.equal(file.type, mime)
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), bytes)
  }
})

test('receipt upload and fallback accept generic MIME and reject empty or HTML responses', async () => {
  assert.ok(isReceiptUpload(new File(['x'], 'receipt.JPEG', { type: 'application/octet-stream' })))
  assert.ok(!isReceiptUpload(new File(['x'], 'invalid.html', { type: 'text/html' })))
  const file = await receiptFile(new Blob(['x'], { type: 'image/jpeg; charset=utf-8' }), payment)
  assert.equal(file.type, 'image/jpeg')
  for (const body of ['', '<!DOCTYPE html>', '{"error":"failed"}'])
    await assert.rejects(receiptFile(new Blob([body]), payment), /Вместо чека/)
})
