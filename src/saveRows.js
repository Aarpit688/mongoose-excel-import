export const connectionLost = err => /Network|ServerSelection|NotConnected/.test(err.name)
const reasonFor = (code, message) => (code === 11000 ? 'already saved' : message)

// One save() per row: slower than insertMany, but pre('save') hooks run.
async function saveOneByOne(fresh) {
  let saved = 0
  const errors = []

  for (const { row, doc } of fresh) {
    try {
      await doc.save()
      saved += 1
    } catch (err) {
      if (connectionLost(err)) throw err
      errors.push({ row, reason: reasonFor(err.code, err.message) })
    }
  }

  return { saved, errors }
}

async function insertBatch(model, batch) {
  try {
    const docs = await model.insertMany(batch.map(f => f.doc), { ordered: false })
    return { saved: docs.length, errors: [] }
  } catch (err) {
    if (!err.writeErrors) throw err                      // e.g. connection lost

    const errors = err.writeErrors.map(e => ({
      row: batch[e.index].row,                           // position in the batch -> Excel row
      reason: reasonFor(e.code, e.errmsg),
    }))
    return { saved: err.insertedDocs.length, errors }
  }
}

export async function saveRows(model, fresh, { dryRun = false, useSave = false, batchSize = 1000, onProgress } = {}) {
  let saved = 0
  const errors = []
  if (dryRun) return { saved, errors }

  for (let start = 0; start < fresh.length; start += batchSize) {
    const batch = fresh.slice(start, start + batchSize)
    const result = useSave ? await saveOneByOne(batch) : await insertBatch(model, batch)
    saved += result.saved
    errors.push(...result.errors)
    await onProgress?.({ done: start + batch.length, total: fresh.length })
  }

  return { saved, errors }
}
