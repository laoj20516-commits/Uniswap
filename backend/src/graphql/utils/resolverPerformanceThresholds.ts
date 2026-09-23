/**
 * Resolver / HTTP slow-path thresholds aligned with `utilities/src/time/time.ts`
 * and `config.logging.slowHttpWarningThresholdMs` (default 5000ms).
 */
import { GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS } from 'utilities/src/time/time.js'
import { getRegisteredAppConfig } from '../../utils/loggerConfigRegistry.js'

export function resolverSlowWarnThresholdMs(): number {
  const fromConfig = getRegisteredAppConfig()?.logging.slowHttpWarningThresholdMs
  if (typeof fromConfig === 'number' && Number.isFinite(fromConfig) && fromConfig > 0) {
    return fromConfig
  }
  return GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS
}

export function isSlowResolverOperation(durationMs: number): boolean {
  return durationMs > resolverSlowWarnThresholdMs()
}
