import { findIn, read } from './query.js'

// Turns a readable cell (a department name) into the _id of the matching document.
export async function resolveLookups(lookups, cleaned) {
  for (const [field, { model, by }] of Object.entries(lookups)) {
    const asStored = value => String(new model({ [by]: value }).get(by))   // applies lowercase, trim, ...
    const rows = cleaned.filter(row => row.clean[field] !== undefined)
    const wanted = [...new Set(rows.map(row => asStored(row.clean[field])))]

    const ids = new Map()                              // value -> matching _ids
    for (const doc of await findIn(model, by, wanted)) {
      const key = String(read(doc, by))
      ids.set(key, [...(ids.get(key) ?? []), doc._id])
    }

    for (const row of rows) {
      const value = row.clean[field]
      const matches = ids.get(asStored(value)) ?? []
      if (matches.length === 1) {
        row.clean[field] = matches[0]
        continue
      }
      delete row.clean[field]
      const reason = matches.length
        ? `more than one ${model.modelName} has ${by} "${value}"`
        : `no ${model.modelName} with ${by} "${value}"`
      row.errors.push({ field, reason })
    }
  }
}
