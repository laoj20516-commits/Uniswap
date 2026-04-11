import type { JsonValue } from '@bufbuild/protobuf'

import { getConnectRestFixtureBaseUrl } from 'uniswap/src/data/rest/fixtures/connectRestFixtureEnv'

type WrappedFixture = {
  _meta?: unknown
  data: JsonValue
}

/**
 * Fetch `{ _meta?, data }` JSON from `baseUrl/outFile` (same layout as `generate-connect-rest-fixtures` output).
 */
export async function fetchConnectRestFixtureWrappedData(outFile: string): Promise<JsonValue> {
  const base = getConnectRestFixtureBaseUrl()
  const safeName = outFile.replace(/^\/+/, '')
  const url = `${base}/${safeName}`
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Connect REST fixture HTTP ${res.status} for ${url}`)
  }
  const json = (await res.json()) as WrappedFixture
  if (json == null || typeof json !== 'object' || !('data' in json)) {
    throw new Error(`Connect REST fixture missing .data: ${url}`)
  }
  return json.data
}
