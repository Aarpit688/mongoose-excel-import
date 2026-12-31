import writeXlsxFile from 'write-excel-file/node'

// A blank sheet with the right headers: the first name accepted for each field.
export function createTemplate(columns) {
  const header = Object.values(columns).map(([name]) => ({ value: name, type: String, fontWeight: 'bold' }))
  return writeXlsxFile([header]).toBuffer()
}
