import { test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { importSheet, createTemplate } from '../src/index.js'
import { parseCsv } from '../src/parseCsv.js'

const Model = mongoose.model('U', new mongoose.Schema({
  email: { type: String, required: true, lowercase: true },
  name: String, salary: Number, meta: mongoose.Schema.Types.Mixed,
  tags: { type: Map, of: String }, address: { city: String },
}))
const columns = { email: ['Email'], name: ['Name'], salary: ['Salary'] }

let saved = []                                       // the fake collection
Model.find = filter => {
  const hits = () => saved.filter(d => [filter.email].flat().concat(filter.email.$in ?? []).includes(d.email))
  return { select: () => ({ lean: async () => hits() }), limit: async () => hits() }
}
const record = fields => {
  const doc = Model.hydrate({ _id: new mongoose.Types.ObjectId(), ...fields })
  doc.saves = 0
  doc.save = async () => { await doc.validate(); doc.saves += 1 }
  return doc
}
const csv = text => Buffer.from(text)
const run = (text, extra) => importSheet(csv(text), { model: Model, columns, matchBy: 'email', format: 'csv', dryRun: true, ...extra })

test('mistyped names are errors', async () => {
  await assert.rejects(run('Email\na@x.com', { matchBy: 'Email' }), /matchBy: "Email"/)
  await assert.rejects(run('Email\na@x.com', { columns: { emial: ['Email'] } }), /"emial" is not a field/)
  await assert.rejects(run('Email\na@x.com', { lookups: { boss: {} } }), /lookups: "boss"/)
  await assert.rejects(run('Email\na@x.com', { matchBy: undefined, updateExisting: true }), /needs matchBy/)
})

test('nested, Mixed and Map fields are accepted', async () => {
  const extra = { 'address.city': ['City'], 'meta.a.b': ['A'], 'tags.x': ['X'] }
  const r = await run('Email,City,A,X\na@x.com,Pune,1,y', { columns: { email: ['Email'], ...extra } })
  assert.equal(r.summary.ready, 1)
})

test('a wrong type gives a short reason', async () => {
  const r = await run('Email,Salary\na@x.com,"1,200"')
  assert.deepEqual(r.rows, [{ row: 2, field: 'salary', reason: '"1,200" is not a valid number' }])
})

test('CSV quotes, line breaks, BOM and delimiter', async () => {
  assert.deepEqual(parseCsv('a,"b ""c""\nd",\r\ne'), [['a', 'b "c"\nd', null], ['e']])
  const r = await run('\uFEFFEmail;Name\r\na@x.com;Asha\r\n', { delimiter: ';' })
  assert.equal(r.summary.ready, 1)
  await assert.rejects(run('Email\n"a'), /never closed/)
  await assert.rejects(run('', { format: 'pdf' }), /format must be/)
  await assert.rejects(importSheet(Buffer.from([0x45, 0xff]), { model: Model, columns, format: 'csv' }), /UTF-8/)
  await assert.rejects(run('Email\na@x.com', { maxBytes: 3 }), /too big/)
})

test('CSV limits apply while reading', async () => {
  await assert.rejects(run('Email\n' + ','.repeat(1_000_000)), /Too many columns/)
  await assert.rejects(run('Email' + '\n'.repeat(1_000_000), { maxRows: 5 }), /Too many rows in the file/)
  assert.equal(parseCsv('a,b\n1,2\n', ',', { maxColumns: 2, maxSheetRows: 2 }).length, 2)
})

test('updateExisting changes only filled cells', async () => {
  saved = [record({ email: 'a@x.com', name: 'Asha', salary: 10 })]
  const r = await run('Email,Name,Salary\nA@X.com,,20\nA@x.com,Again,1', { updateExisting: true, dryRun: false })
  assert.deepEqual(r.summary, { total: 2, ready: 1, failed: 0, duplicates: 1, saved: 0, updates: 1, updated: 1 })
  assert.equal(saved[0].name, 'Asha')
  assert.equal(saved[0].salary, 20)
  assert.equal(saved[0].saves, 1)
})

test('updateExisting: dry run, unchanged rows and ambiguous matches', async () => {
  saved = [record({ email: 'a@x.com', salary: 10 })]
  const file = 'Email,Salary\na@x.com,10'
  assert.equal((await run(file, { updateExisting: true, dryRun: false })).summary.updated, 0)
  await run('Email,Salary\na@x.com,99', { updateExisting: true })
  assert.equal(saved[0].saves, 0)
  saved = [record({ email: 'a@x.com' }), record({ email: 'a@x.com' })]
  const r = await run(file, { updateExisting: true, dryRun: false })
  assert.equal(r.summary.failed, 1)
  assert.match(r.rows[0].reason, /more than one record/)
})

test('template has the first header of each field and can be re-read', async () => {
  const file = await createTemplate(columns)
  const r = await importSheet(file, { model: Model, columns, dryRun: true })
  assert.deepEqual([r.summary.total, r.ignoredColumns], [0, []])
})
