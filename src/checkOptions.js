// Catches names that would otherwise be ignored without a word.
export function checkOptions({ model, columns, matchBy, matchFields, lookups, updateExisting, defaults, validateRow }) {
  if (!model) throw new Error('model is required')
  if (!columns) throw new Error('columns is required')
  const { schema } = model
  const underMixed = field => field.split('.').slice(0, -1)
    .some((_, i, parts) => schema.path(parts.slice(0, i + 1).join('.'))?.instance === 'Mixed')
  const fields = Object.keys(columns)

  const checkField = (option, field) => {
    if (schema.options.strict !== false && schema.pathType(field) === 'adhocOrUndefined' && !underMixed(field)) {
      throw new Error(`${option}: "${field}" is not a field of ${model.modelName}`)
    }
  }
  for (const field of fields) checkField('columns', field)
  for (const field of Object.keys(defaults)) checkField('defaults', field)
  if (validateRow !== undefined && typeof validateRow !== 'function') throw new Error('validateRow must be a function')
  for (const field of Object.keys(lookups)) {
    if (!fields.includes(field)) throw new Error(`lookups: "${field}" is not one of your columns`)
  }
  if (matchBy) {
    const unknown = matchFields.find(f => !fields.includes(f) && !(f in defaults))
    if (unknown !== undefined) throw new Error(`matchBy: "${unknown}" is not one of your columns`)
    if (!matchFields.some(f => fields.includes(f))) throw new Error('matchBy needs at least one of your columns')
  }
  if (updateExisting && !matchFields.length) throw new Error('updateExisting needs matchBy')
}
