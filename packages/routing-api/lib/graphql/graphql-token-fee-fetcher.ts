import { ITokenFeeFetcher } from '@uniswap/smart-order-router/build/main/providers/token-fee-fetcher'
import { IUniGraphQLProvider } from './graphql-provider'
import { TokenFeeMap } from '@uniswap/smart-order-router/build/main/providers/token-fee-fetcher'
import { ProviderConfig } from '@uniswap/smart-order-router/build/main/providers/provider'
import { TokensInfoResponse } from './graphql-schemas'
import { BigNumber, utils } from 'ethers'
import { ChainId } from '@laotl5342/sdk-core'
import { metric } from '@uniswap/smart-order-router/build/main/util/metric'
import { log, MetricLoggerUnit } from '@uniswap/smart-order-router'
import { TokenFeeUtils } from './token-fee-utils'

function feeMapKey(address: string): string {
  return utils.getAddress(address)
}

/** 与后端 FeeData 语义对齐：缺失、空串、0 bps 均视为无有效费（避免 `if ("0")` 误判）。 */
function parseGraphqlFeeBps(raw: string | number | undefined | null): BigNumber | undefined {
  if (raw === undefined || raw === null) {
    return undefined
  }
  const s = typeof raw === 'number' ? String(Math.trunc(raw)) : String(raw).trim()
  if (s === '') {
    return undefined
  }
  const bn = BigNumber.from(s)
  return bn.isZero() ? undefined : bn
}

/* Implementation of the ITokenFeeFetcher interface to give access to Uniswap GraphQL API token fee data.
 * This fetcher is used to get token fees from GraphQL API and fallback to OnChainTokenFeeFetcher if GraphQL API fails
 * or not all addresses could be fetched.
 * Note: OnChainTokenFeeFetcher takes into account the provided blocknumber when retrieving token fees (through providerConfig),
 * but GraphQLTokenFeeFetcher always returns the latest token fee (GraphQl doesn't keep historical data).
 * FOT tax doesn't change often, hence ok to not use blocknumber here.
 * */
export class GraphQLTokenFeeFetcher implements ITokenFeeFetcher {
  private readonly graphQLProvider: IUniGraphQLProvider
  private readonly onChainFeeFetcherFallback: ITokenFeeFetcher
  private readonly chainId: ChainId

  constructor(
    graphQLProvider: IUniGraphQLProvider,
    onChainTokenFeeFetcherFallback: ITokenFeeFetcher,
    chainId: ChainId
  ) {
    this.graphQLProvider = graphQLProvider
    this.onChainFeeFetcherFallback = onChainTokenFeeFetcherFallback
    this.chainId = chainId
  }

  async fetchFees(addresses: string[], providerConfig?: ProviderConfig): Promise<TokenFeeMap> {
    let tokenFeeMap: TokenFeeMap = {}

    // Use GraphQL only for tokens that are not dynamic FOT. For dynamic FOT, use fallback (on chain) as we need latest data.
    const addressesToFetchFeesWithGraphQL = addresses.filter((address) => !TokenFeeUtils.isDynamicFOT(address))
    try {
      if (addressesToFetchFeesWithGraphQL.length > 0) {
        const tokenFeeResponse: TokensInfoResponse = await this.graphQLProvider.getTokensInfo(
          this.chainId,
          addressesToFetchFeesWithGraphQL
        )
        tokenFeeResponse.tokens.forEach((token) => {
          const key = feeMapKey(token.address)
          const buyFeeBps = parseGraphqlFeeBps(token.feeData?.buyFeeBps)
          const sellFeeBps = parseGraphqlFeeBps(token.feeData?.sellFeeBps)
          if (buyFeeBps != null || sellFeeBps != null) {
            const feeTakenOnTransfer = token.feeData?.feeTakenOnTransfer
            const externalTransferFailed = token.feeData?.externalTransferFailed
            const sellReverted = token.feeData?.sellReverted
            tokenFeeMap[key] = {
              buyFeeBps,
              sellFeeBps,
              feeTakenOnTransfer,
              externalTransferFailed,
              sellReverted,
            }
          } else {
            tokenFeeMap[key] = {
              buyFeeBps: undefined,
              sellFeeBps: undefined,
              feeTakenOnTransfer: false,
              externalTransferFailed: false,
              sellReverted: false,
            }
          }
        })
        metric.putMetric('GraphQLTokenFeeFetcherFetchFeesSuccess', 1, MetricLoggerUnit.Count)
      }
    } catch (err) {
      log.error({ err }, `Error calling GraphQLTokenFeeFetcher for tokens: ${addressesToFetchFeesWithGraphQL}`)

      metric.putMetric('GraphQLTokenFeeFetcherFetchFeesFailure', 1, MetricLoggerUnit.Count)
    }

    // GraphQL 可能返回 token 节点但 buy/sell bps 均为空（占位）；此时仍需链上 detector 补 FOT。基础币在 onChain 层会被过滤，保留上方占位即可。
    const addressesToFetchFeesWithFallbackFetcher = addresses.filter((address) => {
      const k = feeMapKey(address)
      const e = tokenFeeMap[k]
      if (!e) {
        return true
      }
      return e.buyFeeBps == null && e.sellFeeBps == null
    })
    if (addressesToFetchFeesWithFallbackFetcher.length > 0) {
      metric.putMetric('GraphQLTokenFeeFetcherOnChainCallbackRequest', 1, MetricLoggerUnit.Count)
      try {
        const tokenFeeMapFromFallback = await this.onChainFeeFetcherFallback.fetchFees(
          addressesToFetchFeesWithFallbackFetcher,
          providerConfig
        )
        for (const [addr, entry] of Object.entries(tokenFeeMapFromFallback)) {
          tokenFeeMap[feeMapKey(addr)] = entry
        }
      } catch (err) {
        log.error(
          { err },
          `Error fetching fees for tokens ${addressesToFetchFeesWithFallbackFetcher} using onChain fallback`
        )
      }
    }

    return tokenFeeMap
  }
}
