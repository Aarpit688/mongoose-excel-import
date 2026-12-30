import { test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import writeXlsxFile from 'write-excel-file/node'
import { importSheet } from '../src/index.js'
import { parseDate } from '../src/cleanValues.js'

const stub = (name, definition, stored = []) => {
  const model = mongoose.model(name, new mongoose.Schema(definition))
  model.queries = []
  model.find = filter => {
    const [[field, { $in }]] = Object.entries(filter)
    model.queries.push($in.length)
    return { select: () => ({ lean: async () => stored.filter(d => $in.includes(field.split('.').reduce((o, k) => o?.[k], d))) }) }
  }
  model.insertMany = async docs => docs
  return model
}
const sheet = lines => writeXlsxFile(lines.map(l => l.map(v => ({ value: v, type: typeof v === 'number' ? Number : String })))).toBuffer()
const people = n => sheet([['Name'], ...Array.from({ length: n }, (_, i) => ['P' + i])])

test('a date typed as an Excel serial number is converted', async () => {
  assert.equal(parseDate(46000).toISOString().slice(0, 10), '2025-12-09')
  assert.equal(parseDate(2026), null)           // a year typed alone is not a serial date
  assert.equal(parseDate(99999999), null)
  const Model = stub('D', { joined: { type: Date, required: true } })
  const r = await importSheet(await sheet([['Joined'], [46000]]), { model: Model, columns: { joined: ['Joined'] }, dryRun: true })
  assert.equal(r.summary.ready, 1)
})

test('duplicates are looked up in batches', async () => {
  const Model = stub('B', { name: String }, [{ name: 'P2400' }])
  const r = await importSheet(await people(2500), { model: Model, columns: { name: ['Name'] }, matchBy: 'name', dryRun: true })
  assert.deepEqual(Model.queries, [1000, 1000, 500])
  assert.equal(r.summary.duplicates, 1)
})

test('rows save in batches and report progress', async () => {
  const Model = stub('P', { name: String })
  const seen = []
  const r = await importSheet(await people(25), {
    model: Model, columns: { name: ['Name'] }, batchSize: 10, onProgress: p => seen.push(`${p.done}/${p.total}`),
  })
  assert.equal(r.summary.saved, 25)
  assert.deepEqual(seen, ['10/25', '20/25', '25/25'])
  await assert.rejects(importSheet(await people(1), { model: Model, columns: { name: ['Name'] }, batchSize: 0 }), /batchSize/)
})

test('a lookup turns a name into an id, and says when it cannot', async () => {
  const sales = new mongoose.Types.ObjectId()
  const Department = stub('Department', { name: { type: String, lowercase: true } }, [
    { _id: sales, name: 'sales' }, { _id: new mongoose.Types.ObjectId(), name: 'hr' }, { _id: new mongoose.Types.ObjectId(), name: 'hr' },
  ])
  const Model = stub('E', { department: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', required: true } })
  let saved
  Model.insertMany = async docs => (saved = docs)
  const r = await importSheet(await sheet([['Department'], ['Sales'], ['Legal'], ['HR']]), {
    model: Model, columns: { department: ['Department'] }, lookups: { department: { model: Department, by: 'name' } },
  })
  assert.equal(String(saved[0].department), String(sales))
  assert.deepEqual(r.rows, [
    { row: 3, field: 'department', reason: 'no Department with name "Legal"' },
    { row: 4, field: 'department', reason: 'more than one Department has name "HR"' },
  ])
})

test('nested fields work, including dates and matchBy', async () => {
  const Model = stub('Nest', { contact: { email: { type: String, required: true } }, job: { start: Date } }, [{ contact: { email: 'old@x.com' } }])
  let saved
  Model.insertMany = async docs => (saved = docs)
  const r = await importSheet(await sheet([['Email', 'Start'], ['new@x.com', '05/12/2026'], ['old@x.com', '05/12/2026']]), {
    model: Model, columns: { 'contact.email': ['Email'], 'job.start': ['Start'] }, matchBy: 'contact.email',
  })
  assert.equal(r.summary.duplicates, 1)
  assert.equal(saved[0].job.start.toISOString().slice(0, 10), '2026-12-05')
})
