// Catches names that would otherwise be ignored without a word.
export function checkOptions({ model, columns, matchBy, lookups, updateExisting }) {
  if (!model) throw new Error('model is required')
  if (!columns) throw new Error('columns is required')
  const { schema } = model
  const underMixed = field => field.split('.').slice(0, -1)
    .some((_, i, parts) => schema.path(parts.slice(0, i + 1).join('.'))?.instance === 'Mixed')
  const fields = Object.keys(columns)

  for (const field of fields) {
    if (schema.options.strict !== false && schema.pathType(field) === 'adhocOrUndefined' && !underMixed(field)) {
      throw new Error(`columns: "${field}" is not a field of ${model.modelName}`)
    }
  }
  for (const field of Object.keys(lookups)) {
    if (!fields.includes(field)) throw new Error(`lookups: "${field}" is not one of your columns`)
  }
  if (matchBy && !fields.includes(matchBy)) throw new Error(`matchBy: "${matchBy}" is not one of your columns`)
  if (updateExisting && !matchBy) throw new Error('updateExisting needs matchBy')
}
