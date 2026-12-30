export function parseDate(value, format = 'DD/MM/YYYY') {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') {
    // Excel's serial date: days since 30/12/1899. The range (1927 to 2119)
    // keeps a year or an ID typed in a date column from becoming a date.
    return value >= 10_000 && value <= 80_000 ? new Date(Date.UTC(1899, 11, 30) + Math.round(value * 864e5)) : null
  }
  if (typeof value !== 'string') return null

  const pattern = format
    .replaceAll('.', '\\.')
    .replace('DD', '(?<d>\\d{1,2})')
    .replace('MM', '(?<m>\\d{1,2})')
    .replace('YYYY', '(?<y>\\d{4})')
  const match = value.trim().match(new RegExp(`^${pattern}$`))
  if (!match) return null

  const { d, m, y } = match.groups
  const date = new Date(Date.UTC(y, m - 1, d))
  const same = date.getUTCMonth() === m - 1 && date.getUTCDate() === Number(d)
  return same ? date : null                             // 31/02 rolls over, so reject
}

export function cleanValues(record, { dateFields = [], dateFormat } = {}) {
  const clean = {}
  const errors = []

  for (const [field, raw] of Object.entries(record)) {
    const value = typeof raw === 'string' ? raw.trim() : raw
    if (value === '' || value === null || value === undefined) continue

    if (!dateFields.includes(field)) {
      clean[field] = value
      continue
    }
    const date = parseDate(value, dateFormat)
    if (date) clean[field] = date
    else errors.push({ field, reason: `"${value}" is not a valid date` })
  }

  return { clean, errors }
}
