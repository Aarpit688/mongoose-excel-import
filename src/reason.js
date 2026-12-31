// Mongoose's own wording for a wrong type is long; custom messages are kept.
export function reason(error) {
  if (error.name !== 'CastError' || !error.message.startsWith('Cast to ')) return error.message
  const kind = error.kind === 'ObjectId' ? 'ID' : error.kind.toLowerCase()
  return `"${error.value}" is not a valid ${kind}`
}
