import { reason } from './reason.js'
import { connectionLost } from './saveRows.js'

const explain = err => (err.name === 'ValidationError'
  ? Object.entries(err.errors).map(([field, e]) => `${field}: ${reason(e)}`).join('; ')
  : err.code === 11000 ? 'already saved' : err.message)

// Loads each record and save()s it, so setters run once, validators and
// pre('save') hooks run, and only the fields filled in the sheet change.
// ponytail: one query and one save per row; switch to bulkWrite if too slow.
export async function updateRows(model, existing, { matchFields, dryRun, batchSize, onProgress }) {
  let updated = 0
  const errors = []

  for (const [i, { row, doc, clean }] of existing.entries()) {
    try {
      const filter = Object.fromEntries(matchFields.map(f => [f, doc.get(f) ?? null]))
      const matches = await model.find(filter).limit(2)
      if (matches.length !== 1) {
        const wanted = matchFields.map(f => `${f} "${doc.get(f) ?? ''}"`).join(' and ')
        errors.push({ row, reason: `${matches.length ? 'more than one record has' : 'no record has'} ${wanted}` })
      } else {
        const changes = Object.fromEntries(Object.entries(clean).filter(([f]) => !matchFields.includes(f)))
        const target = matches[0]
        target.set(changes)
        if (dryRun) await target.validate()
        else if (target.isModified()) {
          await target.save()
          updated += 1
        }
      }
    } catch (err) {
      if (connectionLost(err)) throw err
      errors.push({ row, reason: explain(err) })
    }
    if (!dryRun && ((i + 1) % batchSize === 0 || i + 1 === existing.length)) await onProgress?.(i + 1)
  }

  return { updated, errors }
}
