import { readRows } from './readRows.js'
import { mapColumns } from './mapColumns.js'
import { cleanValues } from './cleanValues.js'
import { checkRows } from './checkRows.js'
import { findDuplicates } from './findDuplicates.js'
import { saveRows } from './saveRows.js'
import { errorFile, ADDED } from './errorFile.js'

export async function importSheet(file, {
  model, columns, dateFormat = 'DD/MM/YYYY', matchBy, dryRun = false, maxRows = 10_000,
}) {
  const { header, rows } = await readRows(file)                          // step 1
  if (rows.length > maxRows) throw new Error(`Too many rows: ${rows.length} (limit ${maxRows})`)

  const { paths } = model.schema
  const required = model.schema.requiredPaths()
    .filter(p => paths[p].defaultValue === undefined)
  const toRecord = mapColumns(header, columns, required)                 // step 2

  const dateFields = Object.keys(columns).filter(f => paths[f]?.instance === 'Date')
  const cleaned = rows.map(({ row, cells }) => ({                        // step 3
    row, ...cleanValues(toRecord(cells), { dateFields, dateFormat }),
  }))

  const { valid, failed } = await checkRows(model, cleaned)              // step 4
  const { fresh, duplicates } = matchBy                                  // step 5
    ? await findDuplicates(model, valid, matchBy)
    : { fresh: valid, duplicates: [] }
  const outcome = await saveRows(model, fresh, { dryRun })               // step 6

  const problems = [
    ...failed.flatMap(f => f.errors.map(e => ({ row: f.row, ...e }))),
    ...duplicates,
    ...outcome.errors,
  ].sort((a, b) => a.row - b.row)

  const accepted = Object.values(columns).flat().map(n => n.trim().toLowerCase())
  const ignoredColumns = header.filter(h =>
    h !== null && !ADDED.includes(h) && !accepted.includes(String(h).trim().toLowerCase()))

  return {
    summary: {
      total: rows.length,
      ready: fresh.length,
      failed: failed.length + outcome.errors.length,
      duplicates: duplicates.length,
      saved: outcome.saved,
    },
    rows: problems,
    ignoredColumns,
    errorFile: problems.length ? await errorFile(header, rows, problems) : null,   // step 7
  }
}
