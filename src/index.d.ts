import type { HydratedDocument, Model } from 'mongoose'

export interface ImportProblem {
  field?: string
  reason: string
}

export interface ImportOptions<TDoc = any> {
  model: Model<TDoc, any, any, any, any, any>
  /** model field -> headers you accept */
  columns: Record<string, string[]>
  /** for dates typed as text, default 'DD/MM/YYYY' */
  dateFormat?: string
  /** a field, or several that must all match */
  matchBy?: string | string[]
  /** values for new records that are not in the sheet; a filled cell wins */
  defaults?: Record<string, unknown>
  /** your own rules, run for rows that pass the schema */
  validateRow?: (
    doc: HydratedDocument<TDoc>,
    info: { row: number },
  ) => RowResult | Promise<RowResult>
  dryRun?: boolean
  updateExisting?: boolean
  useSave?: boolean
  lookups?: Record<string, { model: Model<any, any, any, any, any, any>; by: string }>
  sheet?: string | number
  format?: 'xlsx' | 'csv'
  delimiter?: string
  maxRows?: number
  maxColumns?: number
  maxBytes?: number
  batchSize?: number
  onProgress?: (progress: { done: number; total: number }) => unknown
}

export type RowResult = boolean | string | ImportProblem | Array<string | ImportProblem> | null | undefined | void

export interface ImportResult {
  summary: {
    total: number
    ready: number
    failed: number
    duplicates: number
    saved: number
    updates?: number
    updated?: number
  }
  rows: Array<ImportProblem & { row: number }>
  ignoredColumns: unknown[]
  errorFile: Buffer | null
}

/** The file is at fault, not your code: answer these with a 400. */
export class ImportFileError extends Error {}

export function importSheet<TDoc = any>(file: Buffer | string, options: ImportOptions<TDoc>): Promise<ImportResult>

export function createTemplate(columns: Record<string, string[]>): Promise<Buffer>
