export async function findDuplicates(model, valid, matchBy) {
  const values = valid.map(v => v.doc[matchBy]).filter(v => v != null)
  const found = await model                          // one query for all rows
    .find({ [matchBy]: { $in: values } })
    .select(matchBy)
    .lean()
  const inDb = new Set(found.map(d => String(d[matchBy])))

  const firstRow = new Map()                         // value -> row in this file
  const fresh = []
  const duplicates = []

  for (const item of valid) {
    const value = item.doc[matchBy]
    const key = String(value)

    if (value == null) fresh.push(item)
    else if (inDb.has(key)) duplicates.push({ row: item.row, reason: `${key} is already saved` })
    else if (firstRow.has(key)) duplicates.push({ row: item.row, reason: `same as row ${firstRow.get(key)}` })
    else {
      firstRow.set(key, item.row)
      fresh.push(item)
    }
  }

  return { fresh, duplicates }
}
