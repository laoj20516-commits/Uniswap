import type { JsonObject, JsonValue } from '@bufbuild/protobuf'
import { ListPoolsResponse } from '@uniswap/client-pools/dist/pools/v1/api_pb'
import { Token as SearchToken } from '@uniswap/client-search/dist/search/v1/api_pb'
import { searchTokenToCurrencyInfo } from 'uniswap/src/data/rest/searchTokens'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'

/** Wire keys on ListPools JSON (backend connect route); not in pools.v1.ListPoolsResponse proto yet. */
export const LIST_POOLS_TOKEN0_SUMMARY_KEY = 'token0Summary'
export const LIST_POOLS_TOKEN1_SUMMARY_KEY = 'token1Summary'

const LIST_POOLS_PAIR_SUMMARIES = Symbol('listPoolsPairSummaries')

export type ListPoolsTokenSummaryWire = JsonObject

export type ListPoolsPairSummaries = {
  token0?: ListPoolsTokenSummaryWire
  token1?: ListPoolsTokenSummaryWire
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function extractListPoolsPairSummariesFromWire(wire: unknown): ListPoolsPairSummaries {
  if (!isRecord(wire)) {
    return {}
  }
  const token0 = wire[LIST_POOLS_TOKEN0_SUMMARY_KEY]
  const token1 = wire[LIST_POOLS_TOKEN1_SUMMARY_KEY]
  return {
    token0: isRecord(token0) ? (token0 as ListPoolsTokenSummaryWire) : undefined,
    token1: isRecord(token1) ? (token1 as ListPoolsTokenSummaryWire) : undefined,
  }
}

export function stripListPoolsSummariesFromWire(
  wire: Record<string, unknown>,
): Record<string, unknown> {
  const rest = { ...wire }
  delete rest[LIST_POOLS_TOKEN0_SUMMARY_KEY]
  delete rest[LIST_POOLS_TOKEN1_SUMMARY_KEY]
  return rest
}

export function parseListPoolsWireResponse(wire: unknown): ListPoolsResponse {
  const record = isRecord(wire) ? wire : {}
  const poolsWire = stripListPoolsSummariesFromWire(record)
  const response = ListPoolsResponse.fromJson(poolsWire as JsonValue)
  const summaries = extractListPoolsPairSummariesFromWire(record)
  attachListPoolsPairSummaries(response, summaries)
  return response
}

export function attachListPoolsPairSummaries(
  response: ListPoolsResponse,
  summaries: ListPoolsPairSummaries,
): ListPoolsResponse {
  const withSummaries = response as ListPoolsResponseWithSummaries
  withSummaries[LIST_POOLS_PAIR_SUMMARIES] = summaries
  return response
}

type ListPoolsResponseWithSummaries = ListPoolsResponse & {
  [LIST_POOLS_PAIR_SUMMARIES]?: ListPoolsPairSummaries
}

export function getListPoolsPairSummaries(
  response: ListPoolsResponse | undefined,
): ListPoolsPairSummaries | undefined {
  if (!response) {
    return undefined
  }
  return (response as ListPoolsResponseWithSummaries)[LIST_POOLS_PAIR_SUMMARIES]
}

export function listPoolsTokenSummaryToCurrencyInfo(
  summary: ListPoolsTokenSummaryWire | undefined,
): CurrencyInfo | undefined {
  if (!summary) {
    return undefined
  }
  try {
    const token = SearchToken.fromJson(summary)
    return searchTokenToCurrencyInfo(token) ?? undefined
  } catch {
    return undefined
  }
}
