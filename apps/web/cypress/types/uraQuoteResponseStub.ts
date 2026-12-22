/**
 * Cypress-only stub so e2e suites can type `URAQuoteResponse` without pulling
 * router/v3-sdk artifact graphs into `typecheck:cypress`.
 */
export type URAQuoteResponse = {
  routing?: string
  quote?: any
  allQuotes?: any[]
  [key: string]: any
}
