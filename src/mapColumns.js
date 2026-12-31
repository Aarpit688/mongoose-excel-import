const clean = text => String(text ?? '').trim().toLowerCase()

export function mapColumns(header, columns, required = []) {
  const found = {}                       // field -> column position

  for (const [field, names] of Object.entries(columns)) {
    const accepted = names.map(clean)
    const hits = header.flatMap((h, i) => (accepted.includes(clean(h)) ? [i] : []))

    if (hits.length > 1) throw new Error(`Two columns match "${field}"`)
    if (hits.length === 1) found[field] = hits[0]
  }

  const missing = required.filter(field => !(field in found))
    .map(field => columns[field][0])
  if (missing.length) throw new Error(`Missing columns: ${missing.join(', ')}`)

  return cells =>
    Object.fromEntries(Object.entries(found).map(([field, i]) => [field, cells[i]]))
}
