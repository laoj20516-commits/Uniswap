import { describe, expect, it } from '@jest/globals'
import { GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS } from 'utilities/src/time/time.js'
import {
  isSlowResolverOperation,
  resolverSlowWarnThresholdMs,
} from './resolverPerformanceThresholds.js'

describe('resolverPerformanceThresholds', () => {
  it('should treat operations over SLA as slow', () => {
    const threshold = resolverSlowWarnThresholdMs()
    expect(threshold).toBeGreaterThan(0)
    expect(isSlowResolverOperation(threshold + 1)).toBe(true)
    expect(isSlowResolverOperation(threshold)).toBe(false)
  })

  it('should default to GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS when config is absent', () => {
    expect(resolverSlowWarnThresholdMs()).toBe(GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS)
  })
})
