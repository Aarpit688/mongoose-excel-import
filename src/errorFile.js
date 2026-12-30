import writeXlsxFile from 'write-excel-file/node'

export const ADDED = ['Import row', 'Import reason']    // ignored when re-uploaded

const cell = value => {
  if (value === null || value === undefined) return null
  if (value instanceof Date) return { value, type: Date, format: 'dd/mm/yyyy' }
  if (typeof value === 'number') return { value, type: Number }
  if (typeof value === 'boolean') return { value, type: Boolean }
  return { value: String(value), type: String }         // "=1+1" stays text, not a formula
}

export async function errorFile(header, rows, problems) {
  const reasons = new Map()                             // row -> reasons
  for (const { row, field, reason } of problems) {
    const text = field ? `${field}: ${reason}` : reason
    reasons.set(row, [...(reasons.get(row) ?? []), text])
  }

  const keep = header.flatMap((name, i) => (ADDED.includes(name) ? [] : [i]))
  const data = [
    [...keep.map(i => cell(header[i])), ...ADDED.map(cell)],
    ...rows
      .filter(({ row }) => reasons.has(row))
      .map(({ row, cells }) => [...keep.map(i => cell(cells[i])), cell(row), cell(reasons.get(row).join('; '))]),
  ]

  return writeXlsxFile(data).toBuffer()
}
