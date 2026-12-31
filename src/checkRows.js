import { reason } from './reason.js'

export async function checkRows(model, results) {
  const valid = []
  const failed = []

  for (const { row, clean, errors } of results) {
    const doc = new model(clean)
    const problems = [...errors]                       // bad dates from step 3
    const seen = new Set(errors.map(e => e.field))

    try {
      await doc.validate()                             // no database needed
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
