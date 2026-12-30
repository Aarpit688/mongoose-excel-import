// Runs before the spreadsheet parser, which allocates whatever size, row and
// column a file claims to have.
import { Readable } from 'node:stream'
import { Parse } from 'unzipper-esm'           // the unzipper read-excel-file uses

// The library's own XML parser, so both read names the same way. It is internal,
// which is why package.json pins read-excel-file to an exact version.
const { default: parseXml } = await import(
  new URL('../modules/xml/parseXml.js', import.meta.resolve('read-excel-file/node'))
)

const TOO_LARGE = 'File is too large once unzipped'
const MAX_ENTRIES = 1000

const columnNumber = letters => [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0)

export async function checkFile(buffer, { maxSheetRows, maxColumns, maxBytes }) {
  let bytes = 0
  let entries = 0
  const zip = Readable.from([buffer]).pipe(Parse({ forceStream: true }))

  for await (const entry of zip) {
    if (++entries > MAX_ENTRIES) throw new Error('Too many files inside the spreadsheet')
    const claimed = entry.vars.uncompressedSize || 0     // the parser allocates this much
    if (bytes + claimed > maxBytes) throw new Error(TOO_LARGE)

    const chunks = []
    let actual = 0
    for await (const chunk of entry) {
      actual += chunk.length
      if (bytes + actual > maxBytes) throw new Error(TOO_LARGE)
      chunks.push(chunk)
    }
    // The parser trusts a declared size and cuts or pads the data to fit it.
    const declared = !(entry.vars.flags & 0x08) || entry.vars.compressedSize > 0
    if (declared && actual !== claimed) throw new Error('Corrupt spreadsheet')
    bytes += actual

    if (entry.path.endsWith('.xml') || entry.path.endsWith('.rels')) {
      await checkXml(new TextDecoder().decode(Buffer.concat(chunks)), maxSheetRows, maxColumns)
    }
  }
}

function checkRef(ref, pattern, maxSheetRows, maxColumns) {
  if (!ref) return
  const match = ref.match(pattern)
  if (!match) throw new Error('Bad cell reference')
  const { column = '', row } = match.groups
  if (Number(row) > maxSheetRows) throw new Error('Too many rows')
  if (columnNumber(column) > maxColumns) throw new Error('Too many columns')
}

async function checkXml(xml, maxSheetRows, maxColumns) {
  // Never switched off again: the library goes on reading rows after </sheetData>.
  let inSheet = false
  let inRow = false
  let rows = 0
  let cells = 0

  await parseXml(xml, null,
    (tag, attributes) => {
      if (tag === 'sheetData') {
        // a second one makes the library start over and pad the gaps again
        if (inSheet) throw new Error('Bad sheet structure')
        inSheet = true
      } else if (!inSheet) return
      else if (tag === 'row') {
        if (inRow) throw new Error('Bad sheet structure')
        inRow = true
        cells = 0
        if (++rows > maxSheetRows) throw new Error('Too many rows')
        checkRef(attributes.r, /^(?<row>\d{1,7})$/, maxSheetRows, maxColumns)
      } else if (tag === 'c') {
        if (!inRow) throw new Error('Bad sheet structure')
        if (++cells > maxColumns) throw new Error('Too many columns')
        checkRef(attributes.r, /^(?<column>[A-Z]{1,3})(?<row>\d{1,7})$/, maxSheetRows, maxColumns)
      }
    },
    tag => { if (tag === 'row') inRow = false },
  )
}
