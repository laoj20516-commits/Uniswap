import { loadRepoEnvDefaultsOnce } from '../src/config/loadRepoEnvDefaults.js'
import { createChainApolloClient } from '../src/graphql/client.js'
import {
  GET_POOLS_FOR_PAIR_QUERY,
  GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
} from '../src/graphql/queries/poolQueries.js'
import { Chain } from '../src/types/chain.js'
import { ProtocolVersion } from '../src/types/graphql.js'

loadRepoEnvDefaultsOnce()

const weth = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
const rlusd = '0x8292bb45bf1ee4d140127049757c2e0ff06317ed'
const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'

async function queryPair(token0: string, token1: string, label: string) {
  const client = createChainApolloClient(Chain.Ethereum, ProtocolVersion.V4)
  const result = await client.query({
    query: GET_V4_POOLS_FOR_TOKEN_PAIR_QUERY,
    variables: { token0, token1 },
    fetchPolicy: 'network-only',
  })
  console.log(label, result.data?.pools?.length ?? 0, result.errors?.[0]?.message ?? '')
}

async function queryV3Pair(token0: string, token1: string, label: string) {
  const client = createChainApolloClient(Chain.Ethereum, ProtocolVersion.V3)
  const result = await client.query({
    query: GET_POOLS_FOR_PAIR_QUERY,
    variables: { token0, token1 },
    fetchPolicy: 'network-only',
  })
  console.log(label, result.data?.pools?.length ?? 0, result.errors?.[0]?.message ?? '')
}

async function main() {
  await queryPair(weth, rlusd, 'v4 weth-rlusd')
  await queryV3Pair(weth, rlusd, 'v3 weth-rlusd')
  await queryV3Pair(weth, usdc, 'v3 weth-usdc')
  await queryV3Pair(usdc, rlusd, 'v3 usdc-rlusd')
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
