const BATCH = 1000

// Every document whose field is one of the values, asked in batches.
export async function findIn(model, field, values) {
  const found = []
  for (let i = 0; i < values.length; i += BATCH) {
    found.push(...await model.find({ [field]: { $in: values.slice(i, i + BATCH) } }).select(field).lean())
  }
  return found
}

// ids and dates become plain text, so a saved value and a sheet value compare equal
export const keyOf = values => JSON.stringify(values.map(v => (v === null ? null : JSON.stringify(v))))

// Saved documents that may match any of these value lists, one per field.
export async function findExisting(model, fields, wanted) {
  if (fields.length === 1) return findIn(model, fields[0], wanted.map(values => values[0]))

  const found = []
  for (let i = 0; i < wanted.length; i += BATCH) {
    const $or = wanted.slice(i, i + BATCH).map(values => Object.fromEntries(fields.map((f, n) => [f, values[n]])))
    found.push(...await model.find({ $or }).select(fields.join(' ')).lean())
  }
  return found
}

export const read = (doc, path) => path.split('.').reduce((value, key) => value?.[key], doc)   // 'a.b' -> doc.a.b
