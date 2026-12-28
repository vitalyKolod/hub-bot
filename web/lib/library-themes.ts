export const libraryThemes = ['Природа', 'Рождество', 'Зима', 'Причастие', 'Весёлые']

export function cleanTheme(value: string) {
  return value.trim().replace(/\s+/gu, ' ')
}

export function mergeThemes(names: string[], existing: string[] = []) {
  const key = (name: string) => name.toLowerCase().replace(/ё/g, 'е')
  const known = new Map([...libraryThemes, ...existing].map(name => [key(name), name]))
  const result = new Map<string, string>()
  for (const raw of names) {
    const name = cleanTheme(raw)
    const id = key(name)
    if (name && !result.has(id)) result.set(id, known.get(id) ?? name)
  }
  return [...result.values()]
}

export function validTheme(name: unknown): name is string {
  return typeof name === 'string' && name.length <= 40 && /[\p{L}\p{N}]/u.test(name) &&
    cleanTheme(name).toLowerCase() !== 'all' && !/[\p{Cc}]/u.test(name)
}
