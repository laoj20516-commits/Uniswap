/**
 * Maps stack props → Lambda environment keys consumed by lib/util/routingApiResilienceConfig.ts
 * and Tenderly HTTP timeout in lib/handlers/injector-sor.ts.
 *
 * Secrets (pipeline):
 * - tenderly-api secret JSON: tenderly-http-timeout-ms → TENDERLY_HTTP_TIMEOUT_MS
 * - RoutingApiNewSecrets JSON: RPC_GATEWAY_CALL_FAILOVER_ENABLED, RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS,
 *   ROUTING_API_QUOTE_RESILIENCE_HEADERS, ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC
 */

export type RoutingResilienceLambdaEnvProps = {
  tenderlyHttpTimeoutMs?: string
  rpcGatewayCallFailoverEnabled?: string
  rpcGatewayCallFailoverMaxAttempts?: string
  routingApiQuoteResilienceHeaders?: string
  routingApiQuoteCacheHitMaxAgeSec?: string
}

/** Only non-empty strings are emitted so local dev can omit vars and use runtime defaults. */
export function buildRoutingResilienceLambdaEnvironment(p: RoutingResilienceLambdaEnvProps): Record<string, string> {
  const env: Record<string, string> = {}
  if (p.tenderlyHttpTimeoutMs !== undefined && p.tenderlyHttpTimeoutMs !== '') {
    env.TENDERLY_HTTP_TIMEOUT_MS = p.tenderlyHttpTimeoutMs
  }
  if (p.rpcGatewayCallFailoverEnabled !== undefined && p.rpcGatewayCallFailoverEnabled !== '') {
    env.RPC_GATEWAY_CALL_FAILOVER_ENABLED = p.rpcGatewayCallFailoverEnabled
  }
  if (p.rpcGatewayCallFailoverMaxAttempts !== undefined && p.rpcGatewayCallFailoverMaxAttempts !== '') {
    env.RPC_GATEWAY_CALL_FAILOVER_MAX_ATTEMPTS = p.rpcGatewayCallFailoverMaxAttempts
  }
  if (p.routingApiQuoteResilienceHeaders !== undefined && p.routingApiQuoteResilienceHeaders !== '') {
    env.ROUTING_API_QUOTE_RESILIENCE_HEADERS = p.routingApiQuoteResilienceHeaders
  }
  if (p.routingApiQuoteCacheHitMaxAgeSec !== undefined && p.routingApiQuoteCacheHitMaxAgeSec !== '') {
    env.ROUTING_API_QUOTE_CACHE_HIT_MAX_AGE_SEC = p.routingApiQuoteCacheHitMaxAgeSec
  }
  return env
}
