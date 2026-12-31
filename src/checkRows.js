import { reason } from './reason.js'

// A string, { field, reason } or a list of either; nothing means the row is fine.
const toProblems = result => [result ?? []].flat().filter(Boolean)
  .map(p => (typeof p === 'string' ? { reason: p } : p))

export async function checkRows(model, results, { defaults = {}, validateRow } = {}) {
  const valid = []
  const failed = []

  for (const { row, clean, errors } of results) {
    const doc = new model({ ...defaults, ...clean })   // a filled cell wins
    const problems = [...errors]                       // bad dates from step 3
    const seen = new Set(errors.map(e => e.field))

    try {
      await doc.validate()                             // no database needed
      if (validateRow && !problems.length) {
        problems.push(...toProblems(await validateRow(doc, { row })))
        if (!problems.length) await doc.validate()     // it may have set values
      }
    } catch (err) {
      if (err.name !== 'ValidationError') throw err
      for (const [field, e] of Object.entries(err.errors)) {
        if (!seen.has(field)) problems.push({ field, reason: reason(e) })
      }
    }

    if (problems.length) failed.push({ row, errors: problems })
    else valid.push({ row, doc, clean })
  }

  return { valid, failed }
}
