# mongoose-excel-import

Takes an .xlsx file and your Mongoose model, saves the good rows, and says why each other row was not saved.

![A five-row sheet is checked: two rows are ready, two fail with a reason, one is a duplicate](demo.gif)

## Quick start

Needs Mongoose 9 or later and a running MongoDB. In an empty folder (in PowerShell type `curl.exe`):

```
npm install mongoose-excel-import mongoose
curl -LO https://raw.githubusercontent.com/Aarpit688/mongoose-excel-import/main/example/sample.xlsx
```

Save this as `demo.mjs` and run `node demo.mjs`:

```js
import mongoose from 'mongoose'
import { importSheet } from 'mongoose-excel-import'

await mongoose.connect('mongodb://127.0.0.1:27017/import_test') // use a test database
const text = { type: String, required: true }
const Employee = mongoose.model('Employee', new mongoose.Schema({
  name: text, email: { ...text, unique: true }, joiningDate: { type: Date, required: true },
}))
const { summary, rows } = await importSheet('sample.xlsx', {
  model: Employee,
  columns: { name: ['Name'], email: ['Email'], joiningDate: ['Joining Date'] },
  matchBy: 'email', // same email = duplicate
  dryRun: true,     // check everything, save nothing
})
console.log(summary, rows)
await mongoose.disconnect()
```

With an empty database, 2 rows are ready, 2 fail (a bad date and a missing email) and 1 is a duplicate.

## Try the example app (from a clone)
1. `npm install`
2. `npm test` (no database needed)
3. Start MongoDB, then `npm start` and open http://127.0.0.1:3000. Use a test database only.

Sheet columns: Name, Email, Joining Date (dates typed as DD/MM/YYYY).

## Sample
Upload `example/sample.xlsx` and press **Check** with an empty test database. You should get:

```json
{
  "summary": { "total": 5, "ready": 2, "failed": 2, "duplicates": 1, "saved": 0 },
  "rows": [
    { "row": 4, "field": "joiningDate", "reason": "\"31/02/2026\" is not a valid date" },
    { "row": 5, "field": "email", "reason": "Path `email` is required." },
    { "row": 6, "reason": "same as row 2" }
  ],
  "ignoredColumns": []
}
```

To check the sample from a terminal, with `npm start` running (in PowerShell type `curl.exe`):

```
curl -F "file=@example/sample.xlsx" http://127.0.0.1:3000/check
```

## Use it
```js
import { importSheet } from 'mongoose-excel-import'

const result = await importSheet(buffer, {
  model: Employee,
  columns: { email: ['Email', 'E-mail ID'] },  // model field: headers you accept
  dateFormat: 'DD/MM/YYYY',                    // for dates typed as text
  matchBy: 'email',                            // same value = duplicate
  sheet: 'Employees',                          // sheet name or number; default is the first
  useSave: false,                              // true: save() each row so pre('save') hooks run (slower)
  lookups: { department: { model: Department, by: 'name' } },  // cell text -> that document's _id
  batchSize: 1000,                             // rows saved per batch
  onProgress: ({ done, total }) => {},         // called after each batch
  dryRun: true,                                // check everything, save nothing
})
```
Returns `summary`, `rows` (row, field, reason), `ignoredColumns` and `errorFile` (.xlsx buffer or null).

Nested fields use a dotted key: `columns: { 'address.city': ['City'] }`.

## What is read from a cell
- **Dates:** real date cells, text in `dateFormat`, and Excel serial numbers such as 46000 (1927 to 2119). Workbooks using the 1904 date system need real date cells.
- **Formulas:** the value Excel last calculated and saved is used. A formula with no saved value, or one showing an error such as `#DIV/0!`, is read as **empty**. So a required field fails as missing, and an optional field is silently left out.
- **Merged cells:** only the first (top-left) cell holds the value. The other cells are empty, so merged values are not repeated down the rows.

## Limits
- One sheet per import, header in row 1, 10,000 rows by default.
- A file is refused before parsing if it unzips to over 50 MB (`maxBytes`), has more than 100 columns (`maxColumns`), or has rows numbered past twice `maxRows`. Formatting applied to empty cells counts.
- Pass a `Buffer` or a file path.
- The example app refuses requests from other sites but has no login. Keep it on your own machine.
- Never updates existing records.
- The whole file is read into memory; there is no streaming.
- If the connection drops midway, earlier batches stay saved.
- Saving uses `insertMany`, which skips `pre('save')` hooks such as password hashing. Pass `useSave: true` if you need them.
- Keep a unique index on the `matchBy` field: two uploads at once can both pass the duplicate check.
- A dry run cannot promise that a later save will succeed.

## License

MIT
