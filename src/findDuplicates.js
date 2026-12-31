import { findIn, read } from './query.js'

export async function findDuplicates(model, valid, matchBy, updateExisting = false) {
  const values = valid.map(v => v.doc.get(matchBy)).filter(v => v != null)
  const found = await findIn(model, matchBy, values)
  const inDb = new Set(found.map(d => String(read(d, matchBy))))

  const firstRow = new Map()                         // value -> row in this file
  const fresh = []
  const duplicates = []
  const existing = []                                // saved already, to be updated

  for (const item of valid) {
    const value = item.doc.get(matchBy)
    const key = String(value)

    if (value == null) fresh.push(item)
    else if (inDb.has(key) && !updateExisting) duplicates.push({ row: item.row, reason: `${key} is already saved` })
    else if (firstRow.has(key)) duplicates.push({ row: item.row, reason: `same as row ${firstRow.get(key)}` })
    else {
      firstRow.set(key, item.row)
      if (inDb.has(key)) existing.push(item)
      else fresh.push(item)
    }
  }

  return { fresh, duplicates, existing }
}
