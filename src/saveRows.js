export async function saveRows(model, fresh, { dryRun = false } = {}) {
  if (dryRun || fresh.length === 0) return { saved: 0, errors: [] }

  try {
    const docs = await model.insertMany(fresh.map(f => f.doc), { ordered: false })
    return { saved: docs.length, errors: [] }
  } catch (err) {
    if (!err.writeErrors) throw err                      // e.g. connection lost

    const errors = err.writeErrors.map(e => ({
      row: fresh[e.index].row,                           // position in the batch -> Excel row
      reason: e.code === 11000 ? 'already saved' : e.errmsg,
    }))
    return { saved: err.insertedDocs.length, errors }
  }
}
