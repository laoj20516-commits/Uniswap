import type { JsonObject, PartialMessage } from '@bufbuild/protobuf'
import { SearchTokensRequest } from '@uniswap/client-search/dist/search/v1/api_pb'

import { poolsUnaryFixtureBasename } from 'uniswap/src/data/rest/fixtures/connectRestPoolsFixtureHash'

/**
 * Stable on-disk basename for SearchTokens fixtures: `SearchTokens.<hash>.json`
 * (same FNV + address normalization as PoolsService — see `connectRestPoolsFixtureHash.ts`).
 *
 * Wire JSON uses `SearchTokensRequest.fromJson(...).toJson()` so enum / field shapes match
 * `generate-connect-rest-fixtures` when POST bodies are mirrored into the manifest.
 */
function normalizeSearchTokensFixtureQuery(
  input: PartialMessage<SearchTokensRequest>,
): string | null {
  const raw = (input as { searchQuery?: string }).searchQuery
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  return trimmed.length > 0 ? trimmed : null
}

export function searchFixtureBasenameSearchTokens(
  input?: PartialMessage<SearchTokensRequest>,
): string | null {
  if (!input) {
    return null
  }
  if (!normalizeSearchTokensFixtureQuery(input)) {
    return null
  }
  const wire = SearchTokensRequest.fromJson(input as unknown as JsonObject).toJson() as Record<
    string,
    unknown
  >
  return poolsUnaryFixtureBasename('SearchTokens', wire)
}
