# Changelog

## 0.2.1
New:
- `defaults`: set fields that are not in the sheet, such as a company or `createdBy`.
- `validateRow`: your own row rules, with the reason in the same report.
- `matchBy` takes several fields.
- `ImportFileError` for a bad file, so it can be told apart from a bug.
- TypeScript types.

Changed:
- Only required fields listed in `columns` demand a column. Other required fields are
  checked per row, so plugins and `pre('validate')` hooks can fill them.
- `Missing columns` names the header you accept, not the model field.

## 0.2.0
- CSV files (`format`, `delimiter`), `updateExisting` and `createTemplate`.
