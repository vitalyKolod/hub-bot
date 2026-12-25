export function splitAddresses(text: string) {
  return text.trim().split(/(?:\s+|[,;](?=https:\/\/))+/i).filter(Boolean)
    .map(value => value.replace(/[,;]+$/, ''))
}

export function parseRequestLinks(text: string) {
  const values = splitAddresses(text)
  const unique = new Map<string, string>()
  let invalid = 0
  for (const [index, value] of values.entries()) {
    if (value.length > 2048 || !/^https:\/\//i.test(value) || !URL.canParse(value)) {
      invalid ||= index + 1
      continue
    }
    const url = new URL(value)
    if (url.username || url.password) {
      invalid ||= index + 1
      continue
    }
    for (const key of [...url.searchParams.keys()]) if (/^utm_/i.test(key)) url.searchParams.delete(key)
    unique.set(url.href.replace(/\/$/, ''), url.href)
  }
  return { links: [...unique.values()], invalid, repeats: !invalid && values.length > unique.size }
}
