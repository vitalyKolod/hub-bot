export function sbpNumber(value: string) {
  const digits = value.replace(/\D/g, '')
  if (!digits) return ''
  return '+7' + (/^[78]/.test(digits) ? digits.slice(1) : digits)
}

export function formatSbp(value: string) {
  const phone = sbpNumber(value)
  if (phone.length <= 2) return phone
  const n = phone.slice(2)
  return (
    '+7 (' +
    n.slice(0, 3) +
    (n.length > 3 ? ') ' + n.slice(3, 6) : '') +
    (n.length > 6 ? '-' + n.slice(6, 8) : '') +
    (n.length > 8 ? '-' + n.slice(8) : '')
  )
}

// Keep the caret next to the edited digit when separators move.
export function editSbp(input: HTMLInputElement, previous: string, operation: string) {
  const raw = input.value
  const cursor = input.selectionStart ?? raw.length
  let before = raw.slice(0, cursor).replace(/\D/g, '')
  let after = raw.slice(cursor).replace(/\D/g, '')
  if (operation.startsWith('delete') && before + after === previous.replace(/\D/g, '')) {
    if (operation.endsWith('Backward')) before = before.slice(0, -1)
    else after = after.slice(1)
  }
  const value = formatSbp(before + after)
  const count = sbpNumber(before).slice(1).length
  const position = count ? (Array.from(value.matchAll(/\d/g))[count - 1]?.index ?? value.length - 1) + 1 : 0
  input.value = value
  input.setSelectionRange(position, position)
  return value
}
