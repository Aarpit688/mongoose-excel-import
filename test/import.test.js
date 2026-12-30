import { test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import writeXlsxFile from 'write-excel-file/node'
import { readSheet } from 'read-excel-file/node'
import { importSheet } from '../src/index.js'
import { createApp } from '../example/app.js'

// A stand-in for the database, so the tests need no MongoDB.
const Employee = mongoose.model('T', new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  joiningDate: { type: Date, required: true },
}))
const saved = []
Employee.find = ({ email }) => ({ select: () => ({ lean: async () => saved.filter(s => email.$in.includes(s.email)) }) })
Employee.insertMany = async docs => { saved.push(...docs); return docs }

const sheet = lines => writeXlsxFile(lines.map(l => l.map(v => (v === null ? null : { value: v, type: String })))).toBuffer()
const columns = { name: ['Name'], email: ['Email'], joiningDate: ['DOJ'] }
const run = (file, dryRun = false) => importSheet(file, { model: Employee, columns, matchBy: 'email', dryRun })

const file = () => sheet([
  ['Name', 'Email', 'DOJ', 'Notes'],
  ['Asha', 'a@x.com', '05/12/2026', 'hi'],
  [null, null, null, null],
  ['Ravi', 'r@x.com', '31/02/2026', null],
  ['Meena', 'A@x.com', '06/12/2026', null],
])

test('dry run saves nothing', async () => {
  const r = await run(await file(), true)
  assert.deepEqual(r.summary, { total: 3, ready: 1, failed: 1, duplicates: 1, saved: 0 })
  assert.deepEqual(r.rows.map(p => p.row), [4, 5])
  assert.deepEqual(r.ignoredColumns, ['Notes'])
  assert.equal(saved.length, 0)
})

test('good rows save, and the fixed error file uploads and saves', async () => {
  const first = await run(await file())
  assert.equal(first.summary.saved, 1)

  const [header, ...rows] = await readSheet(first.errorFile)
  assert.deepEqual(header, ['Name', 'Email', 'DOJ', 'Notes', 'Import row', 'Import reason'])
  rows[0][2] = '27/02/2026'
  rows[1][1] = 'm@x.com'
  const fixed = await sheet([header, ...rows].map(l => l.map(v => (v === null ? null : String(v)))))

  const second = await run(fixed)
  assert.equal(second.summary.saved, 2)
  assert.deepEqual(second.ignoredColumns, ['Notes'])
})

test('a missing column is named', async () => {
  await assert.rejects(run(await sheet([['Name'], ['Asha']])), /Missing columns: /)
})

test('example app: check, error file, bad upload', async () => {
  const server = createApp(Employee).listen(0)
  const base = `http://127.0.0.1:${server.address().port}`
  const columnsFile = await sheet([['Name', 'Email', 'Joining Date'], ['Zed', 'z@x.com', '31/02/2026']])
  const post = (path, blob) => {
    const body = new FormData()
    body.set('file', new Blob([blob]), 'a.xlsx')
    return fetch(base + path, { method: 'POST', body })
  }
  try {
    assert.equal((await (await post('/check', columnsFile)).json()).summary.failed, 1)
    assert.match((await post('/errors', columnsFile)).headers.get('content-disposition'), /errors\.xlsx/)
    assert.equal((await post('/check', 'not a spreadsheet')).status, 400)
  } finally {
    server.close()
  }
})
