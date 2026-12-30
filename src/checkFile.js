// Runs before the spreadsheet parser, which allocates whatever size, row and
// column a file claims to have.
import { Readable } from 'node:stream'
import { Parse } from 'unzipper-esm'           // the unzipper read-excel-file uses

const TOO_LARGE = 'File is too large once unzipped'
const ROW = /<(?:[\w.-]+:)?row(?=[\s/>])/
const CELL = /<(?:[\w.-]+:)?c(?=[\s/>])/g
const REF = /\sr\s*=\s*(?:"([^"]*)"|'([^']*)')/g

const columnNumber = letters => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)

export async function checkFile(buffer, { maxSheetRows, maxColumns, maxBytes }) {
  let bytes = 0
  const zip = Readable.from([buffer]).pipe(Parse({ forceStream: true }))

  for await (const entry of zip) {
    if (bytes + (entry.vars.uncompressedSize || 0) > maxBytes) throw new Error(TOO_LARGE)

    const chunks = []
    for await (const chunk of entry) {
      bytes += chunk.length                              // the real size, not the claimed one
      if (bytes > maxBytes) throw new Error(TOO_LARGE)
      chunks.push(chunk)
    }
    if (entry.path.endsWith('.xml') || entry.path.endsWith('.rels')) {
      checkXml(Buffer.concat(chunks).toString('utf8'), maxSheetRows, maxColumns)
    }
  }
}

function checkXml(xml, maxSheetRows, maxColumns) {
  const [first, ...rows] = xml.split(ROW)
  if (rows.length === 0 && !first.match(CELL)) return    // not a worksheet

  if (rows.length > maxSheetRows) throw new Error('Too many rows')
  if (rows.some(row => (row.match(CELL)?.length ?? 0) > maxColumns)) throw new Error('Too many columns')

  for (const [, double, single] of xml.matchAll(REF)) {
    const ref = (double ?? single).match(/^([A-Z]{0,3})(\d{1,7})$/)
    if (!ref) throw new Error('Bad cell reference')
    if (Number(ref[2]) > maxSheetRows) throw new Error('Too many rows')
    if (columnNumber(ref[1]) > maxColumns) throw new Error('Too many columns')
  }
}
