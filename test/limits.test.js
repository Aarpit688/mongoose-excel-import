import { test } from 'node:test'
import http from 'node:http'
import assert from 'node:assert/strict'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import mongoose from 'mongoose'
import writeXlsxFile from 'write-excel-file/node'
import { importSheet } from '../src/index.js'
import { createApp } from '../example/app.js'
import { checkFile } from '../src/checkFile.js'

const Model = mongoose.model('L', new mongoose.Schema({ name: String }))
const run = file => importSheet(file, { model: Model, columns: { name: ['Name'] }, dryRun: true })
const real = () => writeXlsxFile([[{ value: 'Name', type: String }], [{ value: 'Asha', type: String }]]).toBuffer()

// a real workbook with extra XML slipped in at the end of the sheet
async function tampered(extra) {
  const files = unzipSync(await real())
  const path = Object.keys(files).find(p => /sheet1\.xml$/.test(p))
  files[path] = strToU8(strFromU8(files[path]).replace('</sheetData>', extra + '</sheetData>'))
  return Buffer.from(zipSync(files))
}

test('a normal file passes the limits', async () => {
  assert.equal((await run(await real())).summary.total, 1)
})

for (const [name, extra, message] of [
  ['a far-away row number', '<row r="30000"><c r="A30000"/></row>', /Too many rows/],
  ['a far-away column', '<row r="3"><c r="ZZ3"/></row>', /Too many columns/],
  ['a disguised row number', '<row r="3e4"></row>', /Bad cell reference/],
  ['too many unnumbered rows', '<row/>'.repeat(20_001), /Too many rows/],
  ['too many unnumbered cells', `<row>${'<c/>'.repeat(101)}</row>`, /Too many columns/],
  ['a file that unzips huge', `<!--${' '.repeat(51 * 1024 * 1024)}-->`, /too large/],
]) {
  test(`rejects ${name}`, async () => {
    await assert.rejects(run(await tampered(extra)), message)
  })
}

test('example app refuses requests from other sites', async () => {
  const server = createApp(Model).listen(0, '127.0.0.1')
  await new Promise(resolve => server.once('listening', resolve))
  const { port } = server.address()
  const post = headers => new Promise((resolve, reject) => {
    http.request({ host: '127.0.0.1', port, method: 'POST', path: '/import', headers }, res => {
      res.resume()
      resolve(res.statusCode)
    }).on('error', reject).end()
  })
  try {
    assert.equal(await post({ origin: 'https://evil.example' }), 403)
    assert.equal(await post({ host: 'evil.example' }), 403)           // DNS rebinding
    assert.equal(await post({ origin: `http://127.0.0.1:${port}` }), 400)  // allowed, but no file
  } finally {
    server.close()
  }
})

// Ways round a check that reads names differently from the spreadsheet parser.
for (const [name, extra, message] of [
  ['a prefixed row number', '<row x:r="30000"></row>', /Too many rows/],
  ['an empty prefix on a column', '<row r="3"><c :r="ZZ3"/></row>', /Too many columns/],
  ['non-ASCII tag prefixes', '<é:row/>'.repeat(20_001), /Too many rows/],
  ['a second sheetData block', '</sheetData><sheetData>', /Bad sheet structure/],
  ['cells outside a row', '<c/>'.repeat(101), /Bad sheet structure/],
  ['rows inside rows', '<row><row/></row>', /Bad sheet structure/],
]) {
  test(`rejects ${name}`, async () => {
    await assert.rejects(run(await tampered(extra)), message)
  })
}

const limits = { maxSheetRows: 100, maxColumns: 10, maxBytes: 1024 * 1024 }

test('rejects rows after sheetData closes', async () => {
  const xml = '<worksheet><sheetData></sheetData><row r="30000"/></worksheet>'
  await assert.rejects(checkFile(Buffer.from(zipSync({ 'a.xml': strToU8(xml) })), limits), /Too many rows/)
})

// the zip header says one size, the data is another
for (const [name, claimed] of [['understates', 2], ['overstates', 600 * 1024]]) {
  test(`rejects a zip that ${name} a file size`, async () => {
    const zip = Buffer.from(zipSync({ 'a.xml': strToU8('<a/>') }))
    zip.writeUInt32LE(claimed, zip.indexOf('504b0304', 0, 'hex') + 22)
    zip.writeUInt32LE(claimed, zip.indexOf('504b0102', 0, 'hex') + 24)
    await assert.rejects(checkFile(zip, limits), /Corrupt spreadsheet/)
  })
}

test('rejects a zip with too many entries', async () => {
  const files = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`${i}.xml`, strToU8('<a/>')]))
  await assert.rejects(checkFile(Buffer.from(zipSync(files)), limits), /Too many files/)
})
