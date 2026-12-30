# mongoose-excel-import

Not on npm yet.

Takes an .xlsx file and your Mongoose model, saves the good rows, and says why each other row was not saved.

## Try it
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

## Use it
```js
import { importSheet } from './src/index.js'

const result = await importSheet(buffer, {
  model: Employee,
  columns: { email: ['Email', 'E-mail ID'] },  // model field: headers you accept
  dateFormat: 'DD/MM/YYYY',                    // for dates typed as text
  matchBy: 'email',                            // same value = duplicate
  sheet: 'Employees',                          // sheet name or number; default is the first
  useSave: false,                              // true: save() each row so pre('save') hooks run (slower)
  dryRun: true,                                // check everything, save nothing
})
```
Returns `summary`, `rows` (row, field, reason), `ignoredColumns` and `errorFile` (.xlsx buffer or null).

## Limits
- One sheet per import, header in row 1, 10,000 rows by default.
- A file is refused before parsing if it unzips to over 50 MB (`maxBytes`), has more than 100 columns (`maxColumns`), or has rows numbered past twice `maxRows`. Formatting applied to empty cells counts.
- Pass a `Buffer` or a file path.
- The example app refuses requests from other sites but has no login. Keep it on your own machine.
- Never updates existing records.
- Saving uses `insertMany`, which skips `pre('save')` hooks such as password hashing. Pass `useSave: true` if you need them.
- Keep a unique index on the `matchBy` field: two uploads at once can both pass the duplicate check.
- A dry run cannot promise that a later save will succeed.

## License

MIT
