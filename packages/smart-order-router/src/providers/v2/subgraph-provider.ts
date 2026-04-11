import { ChainId, Token } from '@uniswap/sdk-core'
import retry from 'async-retry'
import Timeout from 'await-timeout'
import { gql, GraphQLClient } from 'graphql-request'
import _ from 'lodash'

import { log } from '../../util/log'
import { metric } from '../../util/metric'
import { ProviderConfig } from '../provider'

export interface V2SubgraphPool {
  id: string
  token0: {
    id: string
  }
  token1: {
    id: string
  }
  supply: number
  reserve: number
  reserveUSD: number
}

type RawV2SubgraphPool = {
  id: string
  token0: {
    symbol: string
    id: string
  }
  token1: {
    symbol: string
    id: string
  }
  totalSupply: string
  trackedReserveETH: string
  reserveETH: string
  reserveUSD: string
}

/** Base chain VIRTUAL token used in specific V2 pairs (not a one-off token allowlist). */
const BASE_VIRTUAL_V2_PAIR_TOKEN = '0x0b3e328455c4059eeb9e3f84b5543f74e24e7e1b'.toLowerCase()

const UNTRACKED_USD_THRESHOLD_DISABLED = Number.MAX_SAFE_INTEGER / 2

const SUBGRAPH_URL_BY_CHAIN: { [chainId in ChainId]?: string } = {
  [ChainId.MAINNET]: 'https://api.thegraph.com/subgraphs/name/ianlapham/uniswap-v2-dev',
}

const PAGE_SIZE = 1000 // 1k is max possible query size from subgraph.

/**
 * Provider for getting V2 pools from the Subgraph
 *
 * @export
 * @interface IV2SubgraphProvider
 */
export interface IV2SubgraphProvider {
  getPools(tokenIn?: Token, tokenOut?: Token, providerConfig?: ProviderConfig): Promise<V2SubgraphPool[]>
}

export class V2SubgraphProvider implements IV2SubgraphProvider {
  private client: GraphQLClient

  constructor(
    private chainId: ChainId,
    private retries = 2,
    private timeout = 360000,
    private rollback = true,
    private pageSize = PAGE_SIZE,
    private trackedEthThreshold = 0.025,
    private untrackedUsdThreshold = Number.MAX_VALUE,
    private subgraphUrlOverride?: string,
    private bearerToken?: string,
    /**
     * When `untrackedUsdThreshold` is disabled (MAX), subgraph + filter use this floor so pairs with
     * meaningful USD liquidity but low/zero trackedReserveETH are still candidates (replaces per-token hacks).
     */
    private minReserveUsdFloor = 100,
    /** Minimum reserveETH (on-chain) for pairs at or below trackedEthThreshold (BigDecimal string for GraphQL). */
    private supplementalReserveEthFloor = '0.0001'
  ) {
    const subgraphUrl = this.subgraphUrlOverride ?? SUBGRAPH_URL_BY_CHAIN[this.chainId]
    if (!subgraphUrl) {
      throw new Error(`No subgraph url for chain id: ${this.chainId}`)
    }
    log.info('bearerToken is', this.bearerToken)
    if (this.bearerToken) {
      this.client = new GraphQLClient(subgraphUrl, {
        headers: {
          authorization: `Bearer ${this.bearerToken}`,
        },
      })
    } else {
      this.client = new GraphQLClient(subgraphUrl)
    }
  }

  /** Lower bound passed to `reserveUSD_gt` so pairs above our inclusion floor are fetched without per-token queries. */
  private reserveUsdGtForSubgraphQuery(): string {
    if (this.untrackedUsdThreshold >= UNTRACKED_USD_THRESHOLD_DISABLED) {
      return String(Math.max(this.minReserveUsdFloor - 1, 0))
    }
    return String(Math.max(this.untrackedUsdThreshold * 0.99999, 0))
  }

  private poolPassesPostGraphFilters(pool: RawV2SubgraphPool): boolean {
    if (this.isVirtualPairBaseV2Pool(pool)) {
      return true
    }
    const tracked = parseFloat(pool.trackedReserveETH)
    const reserveEth = parseFloat(pool.reserveETH)
    const usd = parseFloat(pool.reserveUSD)
    if (tracked > this.trackedEthThreshold) {
      return true
    }
    if (this.untrackedUsdThreshold >= UNTRACKED_USD_THRESHOLD_DISABLED) {
      if (usd >= this.minReserveUsdFloor) {
        return true
      }
    } else if (usd > this.untrackedUsdThreshold) {
      return true
    }
    return reserveEth > parseFloat(this.supplementalReserveEthFloor) && tracked <= this.trackedEthThreshold
  }

  public async getPools(
    _tokenIn?: Token,
    _tokenOut?: Token,
    providerConfig?: ProviderConfig
  ): Promise<V2SubgraphPool[]> {
    const beforeAll = Date.now()
    let blockNumber = providerConfig?.blockNumber ? await providerConfig.blockNumber : undefined

    log.info(
      `Getting V2 pools from the subgraph with page size ${this.pageSize}${
        providerConfig?.blockNumber ? ` as of block ${providerConfig?.blockNumber}` : ''
      }.`
    )

    const trackedEthThresholdStr = this.trackedEthThreshold.toString()
    const reserveUsdGt = this.reserveUsdGtForSubgraphQuery()

    // Separate queries per subgraph filter (GraphQL has no OR across branches).
    const queries = [
      ...(this.chainId === ChainId.BASE
        ? [
            {
              name: 'Virtual pair pools (token0)',
              query: gql`
                query getVirtualPoolsToken0($pageSize: Int!, $id: String, $virtualToken: String!) {
                  pairs(
                    first: $pageSize
                    ${blockNumber ? `block: { number: ${blockNumber} }` : ``}
                    where: {
                      id_gt: $id,
                      token0: $virtualToken
                    }
                  ) {
                    id
                    token0 { id, symbol }
                    token1 { id, symbol }
                    totalSupply
                    trackedReserveETH
                    reserveETH
                    reserveUSD
                  }
                }
              `,
              variables: { virtualToken: BASE_VIRTUAL_V2_PAIR_TOKEN },
            },
            {
              name: 'Virtual pair pools (token1)',
              query: gql`
                query getVirtualPoolsToken1($pageSize: Int!, $id: String, $virtualToken: String!) {
                  pairs(
                    first: $pageSize
                    ${blockNumber ? `block: { number: ${blockNumber} }` : ``}
                    where: {
                      id_gt: $id,
                      token1: $virtualToken
                    }
                  ) {
                    id
                    token0 { id, symbol }
                    token1 { id, symbol }
                    totalSupply
                    trackedReserveETH
                    reserveETH
                    reserveUSD
                  }
                }
              `,
              variables: { virtualToken: BASE_VIRTUAL_V2_PAIR_TOKEN },
            },
          ]
        : []),
      {
        name: 'Minimum reserve USD pools',
        query: gql`
          query getMinReserveUsdPools($pageSize: Int!, $id: String, $reserveUsdGt: String!) {
            pairs(
              first: $pageSize
              ${blockNumber ? `block: { number: ${blockNumber} }` : ``}
              where: {
                id_gt: $id,
                reserveUSD_gt: $reserveUsdGt
              }
            ) {
              id
              token0 { id, symbol }
              token1 { id, symbol }
              totalSupply
              trackedReserveETH
              reserveETH
              reserveUSD
            }
          }
        `,
        variables: { reserveUsdGt },
      },
      {
        name: 'Low tracked reserve ETH with on-chain reserveETH',
        query: gql`
          query getLowTrackedWithReserveEthPools(
            $pageSize: Int!
            $id: String
            $trackedCeiling: String!
            $minReserveEth: String!
          ) {
            pairs(
              first: $pageSize
              ${blockNumber ? `block: { number: ${blockNumber} }` : ``}
              where: {
                id_gt: $id,
                trackedReserveETH_lte: $trackedCeiling,
                reserveETH_gt: $minReserveEth
              }
            ) {
              id
              token0 { id, symbol }
              token1 { id, symbol }
              totalSupply
              trackedReserveETH
              reserveETH
              reserveUSD
            }
          }
        `,
        variables: {
          trackedCeiling: trackedEthThresholdStr,
          minReserveEth: this.supplementalReserveEthFloor,
        },
      },
      {
        name: 'High tracked reserve ETH pools',
        query: gql`
          query getHighTrackedReservePools($pageSize: Int!, $id: String, $threshold: String!) {
            pairs(
              first: $pageSize
              ${blockNumber ? `block: { number: ${blockNumber} }` : ``}
              where: {
                id_gt: $id,
                trackedReserveETH_gt: $threshold
              }
            ) {
              id
              token0 { id, symbol }
              token1 { id, symbol }
              totalSupply
              trackedReserveETH
              reserveETH
              reserveUSD
            }
          }
        `,
        variables: { threshold: trackedEthThresholdStr },
      },
    ]

    let allPools: RawV2SubgraphPool[] = []
    let outerRetries = 0

    await retry(
      async () => {
        const timeout = new Timeout()

        const fetchPoolsForQuery = async (queryConfig: any): Promise<RawV2SubgraphPool[]> => {
          let lastId = ''
          let pools: RawV2SubgraphPool[] = []
          let poolsPage: RawV2SubgraphPool[] = []
          let totalPages = 0
          let retries = 0

          do {
            totalPages += 1

            const start = Date.now()
            log.info(`Starting fetching for ${queryConfig.name} page ${totalPages} with page size ${this.pageSize}`)

            await retry(
              async () => {
                const before = Date.now()
                const poolsResult = await this.client.request<{
                  pairs: RawV2SubgraphPool[]
                }>(queryConfig.query, {
                  pageSize: this.pageSize,
                  id: lastId,
                  ...queryConfig.variables,
                })
                metric.putMetric(
                  `V2SubgraphProvider.chain_${this.chainId}.getPools.${queryConfig.name
                    .replace(/\s+/g, '_')
                    .toLowerCase()}.paginate.latency`,
                  Date.now() - before
                )

                poolsPage = poolsResult.pairs

                pools = pools.concat(poolsPage)
                if (pools.length > 0) {
                  lastId = pools[pools.length - 1]!.id
                }

                metric.putMetric(
                  `V2SubgraphProvider.chain_${this.chainId}.getPools.${queryConfig.name
                    .replace(/\s+/g, '_')
                    .toLowerCase()}.paginate.pageSize`,
                  poolsPage.length
                )
              },
              {
                retries: this.retries,
                onRetry: (err, retry) => {
                  retries += 1
                  log.error(
                    { err, lastId },
                    `Failed request for ${queryConfig.name} page of pools from subgraph. Retry attempt: ${retry}. LastId: ${lastId}`
                  )
                },
              }
            )
            log.info(`Fetched ${poolsPage.length} pools for ${queryConfig.name} in ${Date.now() - start}ms`)
          } while (poolsPage.length > 0)

          metric.putMetric(
            `V2SubgraphProvider.chain_${this.chainId}.getPools.${queryConfig.name
              .replace(/\s+/g, '_')
              .toLowerCase()}.paginate`,
            totalPages
          )
          metric.putMetric(
            `V2SubgraphProvider.chain_${this.chainId}.getPools.${queryConfig.name
              .replace(/\s+/g, '_')
              .toLowerCase()}.pairs.length`,
            pools.length
          )
          metric.putMetric(
            `V2SubgraphProvider.chain_${this.chainId}.getPools.${queryConfig.name
              .replace(/\s+/g, '_')
              .toLowerCase()}.paginate.retries`,
            retries
          )

          return pools
        }

        try {
          // Fetch pools for each query in parallel
          const poolPromises = queries.map((queryConfig) => fetchPoolsForQuery(queryConfig))
          const allPoolsArrays = await Promise.all(poolPromises)

          // Merge all results and deduplicate by pool ID
          const poolMap = new Map<string, RawV2SubgraphPool>()
          allPoolsArrays.forEach((pools) => {
            pools.forEach((pool) => {
              poolMap.set(pool.id, pool)
            })
          })

          allPools = Array.from(poolMap.values())

          const getPoolsPromise = Promise.resolve(allPools)
          const timerPromise = timeout.set(this.timeout).then(() => {
            throw new Error(`Timed out getting pools from subgraph: ${this.timeout}`)
          })
          allPools = await Promise.race([getPoolsPromise, timerPromise])
          return
        } catch (err) {
          log.error({ err }, 'Error fetching V2 Subgraph Pools.')
          throw err
        } finally {
          timeout.clear()
        }
      },
      {
        retries: this.retries,
        onRetry: (err, retry) => {
          outerRetries += 1
          if (this.rollback && blockNumber && err instanceof Error && _.includes(err.message, 'indexed up to')) {
            metric.putMetric(`V2SubgraphProvider.chain_${this.chainId}.getPools.indexError`, 1)
            blockNumber = blockNumber - 10
            log.info(`Detected subgraph indexing error. Rolled back block number to: ${blockNumber}`)
          }
          metric.putMetric(`V2SubgraphProvider.chain_${this.chainId}.getPools.timeout`, 1)
          allPools = []
          log.info({ err }, `Failed to get pools from subgraph. Retry attempt: ${retry}`)
        },
      }
    )

    metric.putMetric(`V2SubgraphProvider.chain_${this.chainId}.getPools.retries`, outerRetries)

    // Apply the same filtering logic to ensure consistency
    const beforeFilter = Date.now()
    const poolsSanitized: V2SubgraphPool[] = allPools
      .filter((pool) => this.poolPassesPostGraphFilters(pool))
      .map((pool) => {
        return {
          id: pool.id.toLowerCase(),
          token0: {
            id: pool.token0.id.toLowerCase(),
          },
          token1: {
            id: pool.token1.id.toLowerCase(),
          },
          supply: parseFloat(pool.totalSupply),
          reserve: parseFloat(pool.trackedReserveETH),
          reserveUSD: parseFloat(pool.reserveUSD),
        }
      })

    metric.putMetric(`V2SubgraphProvider.chain_${this.chainId}.getPools.filter.latency`, Date.now() - beforeFilter)
    metric.putMetric(`V2SubgraphProvider.chain_${this.chainId}.getPools.untracked.length`, poolsSanitized.length)
    metric.putMetric(
      `V2SubgraphProvider.chain_${this.chainId}.getPools.untracked.percent`,
      (poolsSanitized.length / allPools.length) * 100
    )
    metric.putMetric(`V2SubgraphProvider.chain_${this.chainId}.getPools`, 1)
    metric.putMetric(`V2SubgraphProvider.chain_${this.chainId}.getPools.latency`, Date.now() - beforeAll)

    log.info(
      `Got ${allPools.length} V2 pools from the subgraph (after deduplication). ${poolsSanitized.length} after filtering`
    )

    return poolsSanitized
  }

  // This method checks if a given pool contains the VIRTUAL token.
  public isVirtualPairBaseV2Pool(pool: RawV2SubgraphPool): boolean {
    return (
      this.chainId === ChainId.BASE &&
      (pool.token0.id.toLowerCase() === BASE_VIRTUAL_V2_PAIR_TOKEN ||
        pool.token1.id.toLowerCase() === BASE_VIRTUAL_V2_PAIR_TOKEN)
    )
  }
}
