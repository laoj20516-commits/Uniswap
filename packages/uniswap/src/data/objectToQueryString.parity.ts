/**
 * Locked vectors for production `objectToQueryString` parity.
 * Source of truth: `objectToQueryString.parity.json` (also loaded by backend unitagsLocal tests via fs).
 */
import parityJson from 'uniswap/src/data/objectToQueryString.parity.json'

export type ObjectToQueryStringParityCase = {
  name: string
  input: Record<string, string | number | boolean>
  expected: string
}

export const OBJECT_TO_QUERY_STRING_PARITY_CASES: ReadonlyArray<ObjectToQueryStringParityCase> =
  parityJson as ObjectToQueryStringParityCase[]
