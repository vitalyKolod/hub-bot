// Uploaded PNGs are 128px squares. Ignore transparent padding and near-white
// margins around a bank logo, keeping the whole mark at its original aspect ratio.
export function fitPaymentIcon(image: HTMLImageElement) {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.drawImage(image, 0, 0, size, size)
  const pixels = ctx.getImageData(0, 0, size, size).data
  let left = size,
    top = size,
    right = -1,
    bottom = -1
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      if (pixels[i + 3] < 32 || Math.min(pixels[i], pixels[i + 1], pixels[i + 2]) >= 235) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }
  const side = Math.max(right - left, bottom - top) + 1
  if (side <= 0 || side >= size - 2) return
  // Allow for rounded corners and resampling around padded square logos.
  const crop = side > 32 && Math.abs(right - left - bottom + top) <= 2 ? side * 0.9 : side
  const dx = (size - 1 - left - right) / 2
  const dy = (size - 1 - top - bottom) / 2
  image.style.transform =
    'scale(' + size / crop + ') translate(' + (dx / size) * 100 + '%, ' + (dy / size) * 100 + '%)'
}
