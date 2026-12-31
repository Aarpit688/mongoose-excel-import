import { reason } from './reason.js'

// Nothing or true accepts the row and false rejects it. Otherwise a reason,
// { field, reason } or a list of either. Anything else is a mistake in the hook.
function toProblems(result) {
  if (result === false) return [{ reason: 'rejected by validateRow' }]
  if (result === true) return []
  return [result ?? []].flat()
    .filter(p => p !== undefined && p !== null && p !== false && p !== '')
    .map(p => {
      if (typeof p === 'string') return { reason: p }
      if (typeof p?.reason === 'string') return p
      throw new Error('validateRow must return nothing, true, false, a reason or { field, reason }')
    })
}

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
