import { readSheet } from 'read-excel-file/node'

export async function readRows(file) {
  const [header = [], ...body] = await readSheet(file)

  const rows = body
    .map((cells, i) => ({ row: i + 2, cells }))
    .filter(({ cells }) => cells.some(c => c !== null))

  return { header, rows }
}
