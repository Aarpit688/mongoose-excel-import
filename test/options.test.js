import { test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import writeXlsxFile from 'write-excel-file/node'
import { importSheet } from '../src/index.js'
import { saveRows } from '../src/saveRows.js'

const schema = new mongoose.Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true },
  joiningDate: { type: Date, required: true },
})
const Model = mongoose.model('O', schema)
Model.find = () => ({ select: () => ({ lean: async () => [] }) })

const columns = { name: ['Name'], email: ['Email'], joiningDate: ['Joining Date'] }
const run = (file, extra) => importSheet(file, { model: Model, columns, matchBy: 'email', dryRun: true, ...extra })

test('the sample file gives the result shown in the README', async () => {
  const r = await run('example/sample.xlsx')
  assert.deepEqual(r.summary, { total: 5, ready: 2, failed: 2, duplicates: 1, saved: 0 })
  assert.deepEqual(r.rows, [
    { row: 4, field: 'joiningDate', reason: '"31/02/2026" is not a valid date' },
    { row: 5, field: 'email', reason: 'Path `email` is required.' },
    { row: 6, reason: 'same as row 2' },
  ])
  assert.deepEqual(r.ignoredColumns, [])
})

test('sheet picks a sheet by name or number', async () => {
  const text = rows => rows.map(r => r.map(v => ({ value: v, type: String })))
  const file = await writeXlsxFile([
    { sheet: 'Notes', data: text([['Read me']]) },
    { sheet: 'People', data: text([['Name', 'Email', 'Joining Date'], ['Asha', 'a@example.com', '05/12/2026']]) },
  ]).toBuffer()
  assert.equal((await run(file, { sheet: 'People' })).summary.ready, 1)
  assert.equal((await run(file, { sheet: 2 })).summary.ready, 1)
  await assert.rejects(run(file), /Missing columns/)
})

test('useSave calls save() for each row and reports failures by row', async () => {
  const fail = (name, message, code) => async () => { throw Object.assign(new Error(message), { name, code }) }
  const fresh = [
    { row: 2, doc: { save: async () => {} } },
    { row: 3, doc: { save: fail('MongoServerError', 'E11000', 11000) } },
    { row: 4, doc: { save: fail('Error', 'hook refused') } },
  ]
  assert.deepEqual(await saveRows(Model, fresh, { useSave: true }), {
    saved: 1,
    errors: [{ row: 3, reason: 'already saved' }, { row: 4, reason: 'hook refused' }],
  })
  assert.deepEqual(await saveRows(Model, fresh, { useSave: true, dryRun: true }), { saved: 0, errors: [] })
  const lost = [{ row: 2, doc: { save: fail('MongoNetworkError', 'gone') } }]
  await assert.rejects(saveRows(Model, lost, { useSave: true }), /gone/)
})

test("useSave runs pre('save') hooks", async () => {
  let ran = 0
  const hooked = new mongoose.Schema({ name: String }, { autoIndex: false, autoCreate: false, bufferCommands: false })
  hooked.pre('save', function () { ran += 1; throw new Error('stopped by hook') })
  const Hooked = mongoose.model('H', hooked)
  const r = await saveRows(Hooked, [{ row: 2, doc: new Hooked({ name: 'x' }) }], { useSave: true })
  assert.equal(ran, 1)
  assert.deepEqual(r, { saved: 0, errors: [{ row: 2, reason: 'stopped by hook' }] })
})

test('importSheet requires a model', async () => {
  await assert.rejects(importSheet('example/sample.xlsx', { columns }), /model is required/)
})

test('importSheet requires columns', async () => {
  await assert.rejects(importSheet('example/sample.xlsx', { model: Model }), /columns is required/)
})

test('omitted options are reported before reading the file', async () => {
  await assert.rejects(importSheet('missing.xlsx'), /model is required/)
})
