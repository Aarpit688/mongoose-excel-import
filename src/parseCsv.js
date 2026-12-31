// CSV text -> rows of cells. Handles quotes, "" inside quotes and line breaks
// inside a cell. Empty cells are null, as they are when reading .xlsx.
export function parseCsv(text, delimiter = ',') {
  const rows = []
  let row = []
  let value = ''
  let quoted = false

  const endCell = () => { row.push(value === '' ? null : value); value = '' }
  const endRow = () => { endCell(); rows.push(row); row = [] }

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
