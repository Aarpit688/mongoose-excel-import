const BATCH = 1000

// Every document whose field is one of the values, asked in batches.
export async function findIn(model, field, values) {
  const found = []
  for (let i = 0; i < values.length; i += BATCH) {
    found.push(...await model.find({ [field]: { $in: values.slice(i, i + BATCH) } }).select(field).lean())
  }
  return found
}

export const read = (doc, path) => path.split('.').reduce((value, key) => value?.[key], doc)   // 'a.b' -> doc.a.b
