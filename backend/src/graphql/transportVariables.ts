/**
 * GraphQL POST `variables` 中与 schema 无关、仅 HTTP 层使用的键。
 * 见 `server.ts`：读入 context 后、调用 Apollo 前从 variables 中剥离。
 */

export const UNISWAP_GRAPHQL_TRANSPORT_VARIABLE_KEYS = [
  'logLevel',
  'subgraphQueryTimeout',
  'requestId',
  'userId',
] as const

export function stripUniswapGraphqlTransportVariables(variables: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = { ...variables }
  for (const k of UNISWAP_GRAPHQL_TRANSPORT_VARIABLE_KEYS) {
    delete out[k]
  }
  return out
}
