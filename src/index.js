import { readFile } from 'node:fs/promises'
import { checkFile } from './checkFile.js'
import { readRows, readCsvRows } from './readRows.js'
import { checkOptions } from './checkOptions.js'
import { updateRows } from './updateRows.js'
import { mapColumns } from './mapColumns.js'
import { cleanValues } from './cleanValues.js'
import { checkRows } from './checkRows.js'
import { resolveLookups } from './lookups.js'
import { findDuplicates } from './findDuplicates.js'
import { saveRows } from './saveRows.js'
import { errorFile, ADDED } from './errorFile.js'

export { createTemplate } from './template.js'

export async function importSheet(file, {
  model, columns, dateFormat = 'DD/MM/YYYY', matchBy, dryRun = false, maxRows = 10_000,
  sheet, useSave = false, lookups = {}, batchSize = 1000, onProgress,
  maxColumns = 100, maxBytes = 50 * 1024 * 1024,
  updateExisting = false, format, delimiter = ',',
} = {}) {
  checkOptions({ model, columns, matchBy, lookups, updateExisting })
  const type = format ?? (typeof file === 'string' && /\.csv$/i.test(file) ? 'csv' : 'xlsx')
  if (!['xlsx', 'csv'].includes(type)) throw new Error('format must be "xlsx" or "csv"')
  if (!(Number.isInteger(batchSize) && batchSize > 0)) throw new Error('batchSize must be a positive whole number')
  const buffer = typeof file === 'string' ? await readFile(file) : file
  if (type === 'xlsx') await checkFile(buffer, { maxSheetRows: maxRows * 2 + 1, maxColumns, maxBytes })
  const { header, rows } = type === 'csv'                                // step 1
    ? readCsvRows(buffer, { delimiter, maxColumns, maxSheetRows: maxRows * 2 + 1, maxBytes })
    : await readRows(buffer, sheet)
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
  const { fresh, duplicates, existing = [] } = matchBy                   // step 5
    ? await findDuplicates(model, valid, matchBy, updateExisting)
    : { fresh: valid, duplicates: [] }
  const total = fresh.length + existing.length
  const progress = before => onProgress && (done => onProgress({ done: before + done, total }))
  const inserted = progress(0)
  const outcome = await saveRows(model, fresh, {                         // step 6
    dryRun, useSave, batchSize, onProgress: inserted && (({ done }) => inserted(done)),
  })
  const changes = await updateRows(model, existing, {
    matchBy, dryRun, batchSize, onProgress: progress(fresh.length),
  })
  const rejected = [...outcome.errors, ...changes.errors]

  const problems = [
    ...failed.flatMap(f => f.errors.map(e => ({ row: f.row, ...e }))),
    ...duplicates,
    ...rejected,
  ].sort((a, b) => a.row - b.row)

  const accepted = Object.values(columns).flat().map(n => n.trim().toLowerCase())
  const ignoredColumns = header.filter(h =>
    h !== null && !ADDED.includes(h) && !accepted.includes(String(h).trim().toLowerCase()))

  return {
    summary: {
      total: rows.length,
      ready: total,
      failed: failed.length + rejected.length,
      duplicates: duplicates.length,
      saved: outcome.saved,
      ...(updateExisting && { updates: existing.length, updated: changes.updated }),
    },
    rows: problems,
    ignoredColumns,
    errorFile: problems.length ? await errorFile(header, rows, problems) : null,   // step 7
  }
}
