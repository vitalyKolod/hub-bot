export function annualExpiry(base: Date, years: number) {
  const end = new Date(base)
  end.setUTCFullYear(end.getUTCFullYear() + years)
  end.setUTCHours(23, 59, 59, 999)
  return end
}
