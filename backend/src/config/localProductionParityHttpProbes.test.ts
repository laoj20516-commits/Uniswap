import { describe, expect, it } from '@jest/globals'

import {
  isGasFeeRouteMounted,
  isGraphQLRouteMounted,
  isTradingApiQuoteRouteMounted,
} from './localProductionParityHttpProbes.js'

describe('localProductionParityHttpProbes', () => {
  it('should treat gas-fee 404 as unmounted route', () => {
    expect(isGasFeeRouteMounted(404, 'Not Found')).toBe(false)
  })

  it('should treat gas-fee 400 validation as mounted route', () => {
    expect(isGasFeeRouteMounted(400, { errorCode: 'RequestValidationError' })).toBe(true)
  })

  it('should treat gas-fee 200 gasEstimates as mounted route', () => {
    expect(isGasFeeRouteMounted(200, { gasEstimates: [{ gasFee: '1' }] })).toBe(true)
  })

  it('should treat gas-fee 503 GasEstimationUnavailable as mounted route', () => {
    expect(isGasFeeRouteMounted(503, { errorCode: 'GasEstimationUnavailable' })).toBe(true)
  })

  it('should treat trading quote 404 as unmounted route', () => {
    expect(isTradingApiQuoteRouteMounted(404, 'Not Found')).toBe(false)
  })

  it('should treat trading quote 400 validation as mounted route', () => {
    expect(isTradingApiQuoteRouteMounted(400, { errorCode: 'RequestValidationError' })).toBe(true)
  })

  it('should treat trading quote 200 with routing as mounted route', () => {
    expect(isTradingApiQuoteRouteMounted(200, { routing: 'CLASSIC', quote: {} })).toBe(true)
  })

  it('should treat graphql 200 with data as mounted route', () => {
    expect(isGraphQLRouteMounted(200, { data: { __typename: 'Query' } })).toBe(true)
  })

  it('should treat graphql 404 as unmounted route', () => {
    expect(isGraphQLRouteMounted(404, 'Not Found')).toBe(false)
  })
})
