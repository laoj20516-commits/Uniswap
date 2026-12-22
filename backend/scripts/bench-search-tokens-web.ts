import { print } from 'graphql'
import { GQL_MAINNET_CHAINS } from '../src/constants/enabledChains.js'
import { PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT } from '../src/graphql/queries/playwrightSearchWarmupQueries.js'

const payload = {
  operationName: 'SearchTokensWeb',
  variables: {
    searchQuery: 'uni',
    chains: GQL_MAINNET_CHAINS,
    tokenSearchV2Enabled: true,
  },
  query: print(PLAYWRIGHT_SEARCH_TOKENS_WEB_DOCUMENT),
}

const backendOrigin =
  process.env.BENCH_GRAPHQL_ORIGIN || `http://127.0.0.1:${process.env.BACKEND_PORT || '4000'}`

for (let i = 0; i < 3; i++) {
  const start = Date.now()
  const res = await fetch(`${backendOrigin}/v1/graphql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const text = await res.text()
  const ms = Date.now() - start
  const parsed = JSON.parse(text) as {
    data?: { searchTokens?: unknown[] }
    errors?: Array<{ message: string }>
  }
  console.log(
    JSON.stringify({
      run: i + 1,
      status: res.status,
      ms,
      bytes: text.length,
      tokenCount: parsed.data?.searchTokens?.length ?? 0,
      errors: parsed.errors?.map((e) => e.message) ?? [],
    }),
  )
  if (!res.ok || parsed.errors?.length) {
    process.exit(1)
  }
}
