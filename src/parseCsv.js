// CSV text -> rows of cells. Handles quotes, "" inside quotes and line breaks
// inside a cell. Empty cells are null, as they are when reading .xlsx.
// The limits are checked while reading, so a hostile file cannot fill memory.
export function parseCsv(text, delimiter = ',', { maxColumns = Infinity, maxSheetRows = Infinity } = {}) {
  const rows = []
  let row = []
  let value = ''
  let quoted = false

  const endCell = () => {
    if (row.length >= maxColumns) throw new Error(`Too many columns (limit ${maxColumns})`)
    row.push(value === '' ? null : value)
    value = ''
  }
  const endRow = () => {
    endCell()
    if (rows.length >= maxSheetRows) throw new Error(`Too many rows in the file (limit ${maxSheetRows}, blank ones included)`)
    rows.push(row)
    row = []
  }

  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') value += c
      else if (text[i + 1] === '"') { value += '"'; i++ }
      else quoted = false
    } else if (c === '"' && value === '') quoted = true
    else if (c === delimiter) endCell()
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else value += c
  }

  if (quoted) throw new Error('CSV has a quote that is never closed')
  if (value !== '' || row.length) endRow()
  return rows
}
