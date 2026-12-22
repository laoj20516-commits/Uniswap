/**
 * URL query types aligned with UrlContext's `qs.parse(..., { parseArrays: false })`.
 * Values are string scalars, nested objects, or undefined — no array values.
 */
export interface QueryObject {
  [key: string]: QueryValue | undefined
}

export type QueryValue = string | QueryObject | undefined

export function parseStringQueryValue(value: QueryValue | undefined): string | undefined {
  return typeof value === 'string' ? value : undefined
}
