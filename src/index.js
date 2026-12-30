import { readFile } from 'node:fs/promises'
import { checkFile } from './checkFile.js'
import { readRows } from './readRows.js'
import { mapColumns } from './mapColumns.js'
import { cleanValues } from './cleanValues.js'
import { checkRows } from './checkRows.js'
import { resolveLookups } from './lookups.js'
import { findDuplicates } from './findDuplicates.js'
import { saveRows } from './saveRows.js'
import { errorFile, ADDED } from './errorFile.js'

export async function importSheet(file, {
  model, columns, dateFormat = 'DD/MM/YYYY', matchBy, dryRun = false, maxRows = 10_000,
  sheet, useSave = false, lookups = {}, batchSize = 1000, onProgress,
  maxColumns = 100, maxBytes = 50 * 1024 * 1024,
}) {
  if (!(Number.isInteger(batchSize) && batchSize > 0)) throw new Error('batchSize must be a positive whole number')
  const buffer = typeof file === 'string' ? await readFile(file) : file
  await checkFile(buffer, { maxSheetRows: maxRows * 2 + 1, maxColumns, maxBytes })
  const { header, rows } = await readRows(buffer, sheet)                 // step 1
  if (rows.length > maxRows) throw new Error(`Too many rows: ${rows.length} (limit ${maxRows})`)

  const required = model.schema.requiredPaths()
    .filter(p => model.schema.path(p).defaultValue === undefined)
  const toRecord = mapColumns(header, columns, required)                 // step 2

  const dateFields = Object.keys(columns).filter(f => model.schema.path(f)?.instance === 'Date')
  const cleaned = rows.map(({ row, cells }) => ({                        // step 3
    row, ...cleanValues(toRecord(cells), { dateFields, dateFormat }),
  }))

  await resolveLookups(lookups, cleaned)

  const { valid, failed } = await checkRows(model, cleaned)              // step 4
  const { fresh, duplicates } = matchBy                                  // step 5
    ? await findDuplicates(model, valid, matchBy)
    : { fresh: valid, duplicates: [] }
  const outcome = await saveRows(model, fresh, { dryRun, useSave, batchSize, onProgress }) // step 6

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
