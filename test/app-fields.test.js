import { checkRows } from '../src/checkRows.js'
// Fields your app fills, your own row rules, error types and multi-field matchBy.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import mongoose from 'mongoose'
import { importSheet, ImportFileError } from '../src/index.js'

const schema = new mongoose.Schema({
  companyId: { type: String, required: true },
  name: { type: String, required: true },
  date: { type: Date, required: true },
  branch: String,
  status: String,
  createdBy: String,
})
const columns = { name: ['Name'], date: ['Date'], branch: ['Branch'] }

let saved = []                                       // the fake collection
let inserted = []
const same = (a, b) => (a instanceof Date ? a.getTime() === b?.getTime() : a === (b ?? null))
const matches = (doc, filter) => (filter.$or
  ? filter.$or.some(one => matches(doc, one))
  : Object.entries(filter).every(([k, v]) => (v?.$in ? v.$in.some(x => same(x, doc[k])) : same(v, doc[k]))))

function makeModel(name, s) {
  const Model = mongoose.model(name, s)
  Model.find = filter => {
    const hits = () => saved.filter(d => matches(d, filter))
    return { select: () => ({ lean: async () => hits() }), limit: async () => hits() }
  }
  Model.insertMany = async docs => { inserted.push(...docs); return docs }
  return Model
}
const Holiday = makeModel('Holiday', schema)

// What a multi-tenant plugin does: fill the tenant before validation.
const tenantSchema = schema.clone()
tenantSchema.pre('validate', function () { this.companyId ??= 'from-hook' })
const Tenant = makeModel('TenantHoliday', tenantSchema)

const run = (text, extra) => {
  inserted = []
  return importSheet(Buffer.from(text), {
    model: Holiday, columns, format: 'csv', defaults: { companyId: 'c1' }, ...extra,
  })
}
const record = fields => {
  const doc = Holiday.hydrate({ _id: new mongoose.Types.ObjectId(), ...fields })
  doc.save = async () => { await doc.validate() }
  return doc
}
const day = iso => new Date(`${iso}T00:00:00Z`)

test('a required field filled by a plugin hook needs no column', async () => {
  saved = []
  const r = await run('Name,Date\nHoli,01/03/2026', { model: Tenant, defaults: undefined, dryRun: false })
  assert.equal(r.summary.saved, 1)
  assert.equal(inserted[0].companyId, 'from-hook')
})

test('a required field nobody fills fails the row with a reason', async () => {
  saved = []
  const r = await run('Name,Date\nHoli,01/03/2026', { defaults: undefined, dryRun: true })
  assert.deepEqual(r.rows, [{ row: 2, field: 'companyId', reason: 'Path `companyId` is required.' }])
})

test('defaults set app fields, and fill blank cells only', async () => {
  saved = []
  await run('Name,Date,Branch\nHoli,01/03/2026,\nEid,02/03/2026,Pune', {
    defaults: { companyId: 'c1', createdBy: 'u1', branch: 'HQ' },
  })
  assert.deepEqual(inserted.map(d => [d.companyId, d.createdBy, d.branch]), [['c1', 'u1', 'HQ'], ['c1', 'u1', 'Pune']])
  await assert.rejects(run('Name,Date\nHoli,01/03/2026', { defaults: { compnayId: 'c1' } }), /"compnayId" is not a field/)
})

test('defaults never overwrite a record being updated', async () => {
  const old = record({ companyId: 'c1', name: 'Holi', date: day('2026-03-01'), createdBy: 'first' })
  saved = [old]
  await run('Name,Date,Branch\nHoli,01/03/2026,Pune', {
    defaults: { companyId: 'c1', createdBy: 'second' }, matchBy: ['name', 'date'], updateExisting: true,
  })
  assert.equal(old.branch, 'Pune')
  assert.equal(old.createdBy, 'first')
})

test('validateRow adds your own reasons and can set values', async () => {
  saved = []
  const seen = []
  const r = await run('Name,Date\nHoli,01/03/2026\nEid,02/03/2026\nX,bad', {
    validateRow: async (doc, { row }) => {
      seen.push(row)
      doc.status = 'checked'
      if (doc.name === 'Eid') return [{ field: 'name', reason: 'no' }, 'also no']
    },
  })
  assert.deepEqual(seen, [2, 3])                      // not called for a row that already failed
  assert.deepEqual(r.rows.filter(p => p.row === 3), [
    { row: 3, field: 'name', reason: 'no' }, { row: 3, reason: 'also no' },
  ])
  assert.deepEqual(inserted.map(d => [d.name, d.status]), [['Holi', 'checked']])
  assert.equal(r.summary.failed, 2)
})

test('a value validateRow sets is validated too', async () => {
  saved = []
  const r = await run('Name,Date\nHoli,01/03/2026', { validateRow: doc => { doc.name = undefined }, dryRun: true })
  assert.deepEqual(r.rows, [{ row: 2, field: 'name', reason: 'Path `name` is required.' }])
})

test('matchBy with several fields needs all of them to match', async () => {
  saved = [{ name: 'Holi', date: day('2026-03-01') }, { name: 'Eid', date: day('2026-03-02'), branch: 'Pune' }]
  const r = await run(
    'Name,Date,Branch\nHoli,01/03/2026,\nHoli,01/03/2026,Pune\nEid,02/03/2026,Pune\nHoli,01/03/2026,Pune',
    { matchBy: ['name', 'date', 'branch'], dryRun: true })
  assert.deepEqual(r.rows, [
    { row: 2, reason: 'Holi, 2026-03-01, (blank) is already saved' },
    { row: 4, reason: 'Eid, 2026-03-02, Pune is already saved' },
    { row: 5, reason: 'same as row 3' },
  ])
  assert.equal(r.summary.ready, 1)
  await assert.rejects(run('Name,Date\nHoli,01/03/2026', { matchBy: ['name', 'nope'] }), /matchBy: "nope"/)
  await assert.rejects(run('Name,Date\nHoli,01/03/2026', { matchBy: [] }), /matchBy/)
})

test('rows with every matchBy field blank are never duplicates', async () => {
  saved = [{ name: 'Holi' }]
  const r = await run('Name,Date,Branch\nHoli,01/03/2026,\nHoli,02/03/2026,', {
    matchBy: ['branch', 'status'], columns: { ...columns, status: ['Status'] }, dryRun: true,
  })
  assert.equal(r.summary.duplicates, 0)
})

test('a bad file throws ImportFileError; a bad option does not', async () => {
  const bad = (file, extra) => importSheet(file, { model: Holiday, columns, defaults: { companyId: 'c1' }, ...extra })
  const csv = text => bad(Buffer.from(text), { format: 'csv' })
  await assert.rejects(bad(Buffer.from('not a zip')), ImportFileError)
  await assert.rejects(bad(Buffer.from([0x45, 0xff]), { format: 'csv' }), ImportFileError)
  await assert.rejects(csv('Name\nHoli'), { name: 'ImportFileError', message: 'Missing columns: Date' })
  await assert.rejects(csv('Name,Name,Date\n'), ImportFileError)
  await assert.rejects(bad(Buffer.from('Name,Date\na,1\nb,2'), { format: 'csv', maxRows: 1 }), ImportFileError)
  await assert.rejects(bad(Buffer.from(''), { format: 'pdf' }), { name: 'Error' })
  await assert.rejects(bad(Buffer.from(''), { matchBy: 'nope' }), { name: 'Error' })
  await assert.rejects(bad('no-such-file.xlsx'), { code: 'ENOENT' })
})

test('an empty matchBy still means no matching, as in 0.1.0', async () => {
  saved = []
  for (const matchBy of [null, '', undefined]) {
    assert.equal((await run('Name,Date\nHoli,01/03/2026', { matchBy, dryRun: true })).summary.ready, 1)
  }
})

test('validateRow may return true or false; other values are errors', async () => {
  const M = mongoose.model('Bools', new mongoose.Schema({ stock: Number }))
  const check = validateRow => checkRows(M, [{ row: 2, clean: { stock: 5 }, errors: [] }], { validateRow })
  assert.equal((await check(() => true)).valid.length, 1)
  assert.equal((await check(() => [false, undefined])).valid.length, 1)
  assert.deepEqual((await check(() => false)).failed[0].errors, [{ reason: 'rejected by validateRow' }])
  await assert.rejects(check(() => 5), /validateRow must return/)
  await assert.rejects(check(() => ({ field: 'stock' })), /validateRow must return/)
})
