import { findExisting, keyOf, read } from './query.js'

const show = value => (value == null ? '(blank)' : value instanceof Date ? value.toISOString().slice(0, 10) : String(value))

export async function findDuplicates(model, valid, fields, updateExisting = false) {
  const keyed = valid.map(item => ({ item, values: fields.map(f => item.doc.get(f) ?? null) }))
  const wanted = keyed.map(k => k.values).filter(values => values.some(v => v !== null))
  const found = await findExisting(model, fields, wanted)
  const inDb = new Set(found.map(doc => keyOf(fields.map(f => read(doc, f) ?? null))))

  const firstRow = new Map()                         // key -> row in this file
  const fresh = []
  const duplicates = []
  const existing = []                                // saved already, to be updated

  for (const { item, values } of keyed) {
    const key = keyOf(values)
    const name = values.map(show).join(', ')

    if (values.every(v => v === null)) fresh.push(item)    // nothing to compare
    else if (inDb.has(key) && !updateExisting) duplicates.push({ row: item.row, reason: `${name} is already saved` })
    else if (firstRow.has(key)) duplicates.push({ row: item.row, reason: `same as row ${firstRow.get(key)}` })
    else {
      firstRow.set(key, item.row)
      if (inDb.has(key)) existing.push(item)
      else fresh.push(item)
    }
  }

  return { fresh, duplicates, existing }
}
