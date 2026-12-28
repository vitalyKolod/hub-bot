async function decodeTiff(file: File) {
  const [utif, data] = await Promise.all([import('utif2'), file.arrayBuffer()])
  const [page] = utif.decode(data)
  const width = Number(page?.t256)
  const height = Number(page?.t257)
  if (!(width > 0 && height > 0 && width * height <= 32_000_000)) throw new Error('Неверный размер TIFF')
  utif.decodeImage(data, page)
  const pixels = new Uint8ClampedArray(utif.toRGBA8(page))
  return createImageBitmap(new ImageData(pixels, width, height))
}

export async function viewableReceipt(file: File): Promise<File> {
  if (['image/jpeg', 'image/png', 'application/pdf'].includes(file.type)) return file
  const name = file.name.slice(0, file.name.lastIndexOf('.'))
  if (file.type === 'image/heic' || file.type === 'image/heif') {
    const { heicTo } = await import('heic-to')
    const jpeg = await heicTo({ blob: file, type: 'image/jpeg', quality: 0.96 })
    return new File([jpeg], name + '.jpg', { type: 'image/jpeg' })
  }
  const bitmap = file.type === 'image/tiff' ? await decodeTiff(file) : await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Не удалось создать изображение')
    context.drawImage(bitmap, 0, 0)
    return await new Promise<File>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(new File([blob], name + '.png', { type: 'image/png' }))
        else reject(new Error('Не удалось сохранить PNG'))
      }, 'image/png')
    })
  } finally {
    bitmap.close()
  }
}

export async function methodIcon(file: File) {
  if (!file.size || file.size > 15_000_000) throw new Error('size')
  const source = /\.(heic|heif|tiff?)$/i.test(file.name)
    ? await viewableReceipt(new File([file], file.name, { type: /\.hei/i.test(file.name) ? 'image/heic' : 'image/tiff' }))
    : file
  const url = URL.createObjectURL(source)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')
    if (!ctx || !image.naturalWidth || !image.naturalHeight) throw new Error('image')
    const scale = 128 / Math.max(image.naturalWidth, image.naturalHeight)
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale
    ctx.drawImage(image, (128 - w) / 2, (128 - h) / 2, w, h)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
