type Link = { label: string; url: string }
export function orderedLinks(links: Link[], inputs = false) {
  const rest = [...links]
  const primary: Link[] = []
  for (const [label, pattern] of [['Источник', /^(источник|source)$/i], ['Скачать', /^(скачать|download)$/i]] as const) {
    const index = rest.findIndex(link => pattern.test(link.label.trim()))
    if (index >= 0) primary.push({ label, url: rest.splice(index, 1)[0].url })
    else if (inputs) primary.push({ label, url: '' })
  }
  return primary.concat(rest)
}

export function packDetailLinks(links: Link[]) {
  const ordered = orderedLinks(links)
  const source = ordered.find(link => link.label === 'Источник')
  const primary = ordered.find(link => link.label === 'Скачать')
  // Older packs may only have individual files, with no shared folder.
  return { source, files: primary ? [primary] : ordered.filter(link => link.label !== 'Источник') }
}
