import { readSheet } from 'read-excel-file/node'
import { parseCsv } from './parseCsv.js'

function toRows([header = [], ...body]) {
  const rows = body
    .map((cells, i) => ({ row: i + 2, cells }))
    .filter(({ cells }) => cells.some(c => c !== null))

  return { header, rows }
}

export async function readRows(file, sheet) {
  return toRows(await readSheet(file, sheet))
}

export function readCsvRows(buffer, { delimiter, maxColumns, maxSheetRows, maxBytes }) {
  if (buffer.length > maxBytes) throw new Error(`File is too big (limit ${maxBytes} bytes)`)

  let text
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    throw new Error('CSV is not UTF-8. In Excel, save it as "CSV UTF-8"')
  }

  return toRows(parseCsv(text, delimiter, { maxColumns, maxSheetRows }))
}
