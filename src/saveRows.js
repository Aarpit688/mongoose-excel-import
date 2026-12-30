const connectionLost = err => /Network|ServerSelection|NotConnected/.test(err.name)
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

export async function saveRows(model, fresh, { dryRun = false, useSave = false } = {}) {
  if (dryRun || fresh.length === 0) return { saved: 0, errors: [] }
  if (useSave) return saveOneByOne(fresh)

  try {
    const docs = await model.insertMany(fresh.map(f => f.doc), { ordered: false })
    return { saved: docs.length, errors: [] }
  } catch (err) {
    if (!err.writeErrors) throw err                      // e.g. connection lost

    const errors = err.writeErrors.map(e => ({
      row: fresh[e.index].row,                           // position in the batch -> Excel row
      reason: reasonFor(e.code, e.errmsg),
    }))
    return { saved: err.insertedDocs.length, errors }
  }
}
