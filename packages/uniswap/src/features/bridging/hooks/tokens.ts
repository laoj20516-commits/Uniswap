import { ApolloQueryResult, OperationVariables } from '@apollo/client'
import { useCallback, useMemo } from 'react'
import { filter } from 'uniswap/src/components/TokenSelector/filter'
import { usePortfolioBalancesForAddressById } from 'uniswap/src/components/TokenSelector/hooks/usePortfolioBalancesForAddressById'
import { createEmptyTokenOptionFromBridgingToken } from 'uniswap/src/components/TokenSelector/utils'
import { OnchainItemListOptionType, TokenOption } from 'uniswap/src/components/lists/items/types'
import { useTradingApiSwappableTokensQuery } from 'uniswap/src/data/apiClients/tradingApi/useTradingApiSwappableTokensQuery'
import { tradingApiSwappableTokenToCurrencyInfo } from 'uniswap/src/data/apiClients/tradingApi/utils/tradingApiSwappableTokenToCurrencyInfo'
import { useCrossChainBalances } from 'uniswap/src/data/balances/hooks/useCrossChainBalances'
import { useTokenProjectsQuery } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { ChainId, GetSwappableTokensResponse } from 'uniswap/src/data/tradingApi/__generated__'
import { GqlResult } from 'uniswap/src/data/types'
import { TradeableAsset } from 'uniswap/src/entities/assets'
import { ALL_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import { fromGraphQLChain, toSupportedChainId } from 'uniswap/src/features/chains/utils'
import { CurrencyInfo, PortfolioBalance } from 'uniswap/src/features/dataApi/types'
import { currencyIdToContractInput } from 'uniswap/src/features/dataApi/utils'
import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  getTokenAddressFromChainForTradingApi,
  toTradingApiSupportedChainId,
} from 'uniswap/src/features/transactions/swap/utils/tradingApi'
import {
  buildCurrencyId,
  buildNativeCurrencyId,
  isNativeCurrencyAddress,
} from 'uniswap/src/utils/currencyId'
import { getLogger } from 'utilities/src/logger/logger'
/**
 * Maps Trading API chain IDs to frontend UniverseChainId
 * Note: Backend returns production chain IDs consistent with sdk-core (e.g., 130 for Unichain),
 * so this function mainly uses standard conversion. Kept for backward compatibility.
 */
function mapTradingApiChainIdToUniverseChainId(tradingApiChainId: number): UniverseChainId | null {
  // Backend now returns frontend-compatible chain IDs, so we can use standard conversion
  // This function is kept for backward compatibility and potential future mappings
  return toSupportedChainId(tradingApiChainId)
}

export function useBridgingTokenWithHighestBalance({
  address,
  currencyAddress,
  currencyChainId,
}: {
  address: Address
  currencyAddress: Address
  currencyChainId: UniverseChainId
}): {
  data:
    | {
        token: GetSwappableTokensResponse['tokens'][number]
        balance: PortfolioBalance
        currencyInfo: CurrencyInfo
      }
    | undefined
  isLoading: boolean
} {
  const currencyId = buildCurrencyId(currencyChainId, currencyAddress)
  // Convert string address to Address type (0x${string}) for type safety
  const tokenIn = currencyAddress
    ? (getTokenAddressFromChainForTradingApi(
        (currencyAddress.startsWith('0x') ? currencyAddress : `0x${currencyAddress}`) as Address,
        currencyChainId,
      ) as Address)
    : undefined
  const tokenInChainId = toTradingApiSupportedChainId(currencyChainId)

  const { data: tokenProjectsData, loading: tokenProjectsLoading } = useTokenProjectsQuery({
    variables: { contracts: [currencyIdToContractInput(currencyId)] },
  })

  const crossChainTokens = tokenProjectsData?.tokenProjects?.[0]?.tokens

  const { otherChainBalances } = useCrossChainBalances({
    address,
    currencyId,
    crossChainTokens,
    fetchPolicy: 'cache-first',
  })

  const { data: bridgingTokens, isLoading: bridgingTokensLoading } =
    useTradingApiSwappableTokensQuery({
      params:
        otherChainBalances && otherChainBalances?.length > 0 && tokenIn && tokenInChainId
          ? {
              tokenIn,
              tokenInChainId,
            }
          : undefined,
    })

  const isLoading = tokenProjectsLoading || bridgingTokensLoading

  return useMemo(() => {
    if (!otherChainBalances || !bridgingTokens?.tokens) {
      return { data: undefined, isLoading }
    }

    const tokenWithHighestBalance = bridgingTokens.tokens.reduce<
      | {
          token: GetSwappableTokensResponse['tokens'][number]
          balance: PortfolioBalance
          currencyInfo: CurrencyInfo
        }
      | undefined
    >((currentHighest, token) => {
      const balance = otherChainBalances.find(
        (b) => b.currencyInfo.currency.chainId === token.chainId,
      )

      if (!balance?.balanceUSD) {
        return currentHighest
      }

      if (
        !currentHighest ||
        !currentHighest.balance.balanceUSD ||
        balance.balanceUSD > currentHighest.balance.balanceUSD
      ) {
        const currencyInfo = tradingApiSwappableTokenToCurrencyInfo(token)

        if (!currencyInfo) {
          getLogger().error(new Error('Failed to convert swappable token to currency info'), {
            tags: {
              file: 'bridging/hooks/tokens.ts',
              function: 'useBridgingTokenWithHighestBalance',
            },
            extra: { token },
          })
          return currentHighest
        }

        return {
          token,
          balance,
          currencyInfo,
        }
      }

      return currentHighest
    }, undefined)

    return { data: tokenWithHighestBalance, isLoading }
  }, [otherChainBalances, bridgingTokens, isLoading])
}

export function useBridgingTokensOptions({
  oppositeSelectedToken,
  walletAddress,
  chainFilter,
}: {
  oppositeSelectedToken: TradeableAsset | undefined
  walletAddress: Address | undefined
  chainFilter: UniverseChainId | null
}): GqlResult<TokenOption[] | undefined> & { shouldNest?: boolean } {
  const tokenIn = oppositeSelectedToken?.address
    ? (getTokenAddressFromChainForTradingApi(
        oppositeSelectedToken.address,
        oppositeSelectedToken.chainId,
      ) as Address)
    : undefined
  const tokenInChainId = toTradingApiSupportedChainId(oppositeSelectedToken?.chainId)

  // If no token is selected, use native ETH on Ethereum mainnet as default to fetch bridging tokens
  // This ensures we always have some tokens to display, even when user hasn't selected a token yet
  const defaultTokenIn = NATIVE_ADDRESS_FOR_TRADING_API
  const defaultTokenInChainId = ChainId._1 // Ethereum mainnet

  const {
    data: bridgingTokens,
    isLoading: loadingBridgingTokens,
    error: errorBridgingTokens,
    refetch: refetchBridgingTokens,
  } = useTradingApiSwappableTokensQuery({
    params:
      tokenIn && tokenInChainId
        ? {
            tokenIn,
            tokenInChainId,
          }
        : {
            // Fallback to native ETH on Ethereum mainnet when no token is selected
            tokenIn: defaultTokenIn,
            tokenInChainId: defaultTokenInChainId,
          },
  })

  // Get portfolio balance for returned tokens
  const {
    data: portfolioBalancesById,
    error: portfolioBalancesByIdError,
    refetch: portfolioBalancesByIdRefetch,
    loading: loadingPorfolioBalancesById,
  } = usePortfolioBalancesForAddressById(walletAddress)

  // Get token projects from GraphQL API as fallback for logos
  // This provides an additional data source when Trading API logo is null
  const currencyIds = useMemo(() => {
    if (!bridgingTokens?.tokens) {
      return []
    }
    return bridgingTokens.tokens
      .map((token) => {
        const chainId = mapTradingApiChainIdToUniverseChainId(token.chainId)
        if (!chainId) {
          return undefined
        }
        const isNative = token.address === NATIVE_ADDRESS_FOR_TRADING_API
        return isNative ? buildNativeCurrencyId(chainId) : buildCurrencyId(chainId, token.address)
      })
      .filter((id): id is string => id !== undefined)
  }, [bridgingTokens?.tokens])

  const { data: tokenProjectsData } = useTokenProjectsQuery({
    variables: { contracts: currencyIds.map((id) => currencyIdToContractInput(id)) },
    skip: currencyIds.length === 0,
    fetchPolicy: 'cache-first', // Use cache to avoid unnecessary requests
  })

  // Debug logging in development
  if (process.env.NODE_ENV === 'development') {
    if (tokenProjectsData?.tokenProjects) {
      getLogger().debug(
        'bridging/hooks/tokens.ts',
        'useBridgingTokensOptions',
        'tokenProjectsData received',
        {
          tags: { file: 'bridging/hooks/tokens.ts', function: 'useBridgingTokensOptions' },
          extra: {
            projectCount: tokenProjectsData.tokenProjects.length,
            projects: tokenProjectsData.tokenProjects.map((p) => ({
              id: p?.id,
              logoUrl: p?.logo?.url,
              tokenCount: p?.tokens?.length || 0,
            })),
            currencyIdsCount: currencyIds.length,
            currencyIds,
          },
        },
      )
    }
  }

  // Create a map of currencyId -> logoUrl from GraphQL API
  const graphQLLogoUrlById = useMemo(() => {
    const map: Record<string, string | undefined> = {}
    if (!tokenProjectsData?.tokenProjects) {
      return map
    }
    tokenProjectsData.tokenProjects.forEach((project) => {
      const logoUrl = project?.logo?.url
      if (!logoUrl) {
        return
      }
      project?.tokens?.forEach((token) => {
        // Handle both cases: token.address can be null for native tokens
        if (token?.chain) {
          const chainId = fromGraphQLChain(token.chain)
          if (!chainId) {
            return
          }
          const currencyId = isNativeCurrencyAddress(chainId, token?.address)
            ? buildNativeCurrencyId(chainId)
            : buildCurrencyId(chainId, token?.address ?? '')
          map[currencyId.toLowerCase()] = logoUrl
          // Debug logging in development
          if (process.env.NODE_ENV === 'development') {
            getLogger().debug('bridging/hooks/tokens.ts', 'graphQLLogoUrlById', 'Mapped logoUrl', {
              tags: { file: 'bridging/hooks/tokens.ts', function: 'graphQLLogoUrlById' },
              extra: {
                currencyId: currencyId.toLowerCase(),
                logoUrl,
                chainId,
                tokenAddress: token.address || 'null',
                isNative: isNativeCurrencyAddress(chainId, token?.address),
              },
            })
          }
        }
      })
    })
    return map
  }, [tokenProjectsData])

  const tokenOptions = useBridgingTokensToTokenOptions(
    bridgingTokens?.tokens,
    portfolioBalancesById,
    graphQLLogoUrlById,
  )
  // Filter out tokens that are not on the current chain, unless the input token is the same as the current chain
  const isSameChain = oppositeSelectedToken?.chainId === chainFilter
  const shouldFilterByChain = chainFilter !== null && !isSameChain
  const filteredTokenOptions = useMemo(
    () => filter(tokenOptions ?? null, shouldFilterByChain ? chainFilter : null),
    [tokenOptions, shouldFilterByChain, chainFilter],
  )

  const error =
    (!portfolioBalancesById && portfolioBalancesByIdError) || (!tokenOptions && errorBridgingTokens)

  const refetch = useCallback(
    async (
      _variables?: Partial<OperationVariables>,
    ): Promise<ApolloQueryResult<TokenOption[] | undefined>> => {
      // Refetch both queries
      const portfolioResult = portfolioBalancesByIdRefetch?.(_variables)
      await refetchBridgingTokens?.()
      // Return the portfolio refetch result if available, otherwise create a result
      if (portfolioResult) {
        return portfolioResult as Promise<ApolloQueryResult<TokenOption[] | undefined>>
      }
      // Fallback: return a result that matches the expected type
      return {
        data: filteredTokenOptions,
        loading: false,
        networkStatus: 7, // ready
      } as ApolloQueryResult<TokenOption[] | undefined>
    },
    [portfolioBalancesByIdRefetch, refetchBridgingTokens, filteredTokenOptions],
  )

  return {
    data: filteredTokenOptions,
    loading: loadingBridgingTokens || loadingPorfolioBalancesById,
    error: error || undefined,
    refetch,
    shouldNest: !shouldFilterByChain,
  }
}

function useBridgingTokensToTokenOptions(
  bridgingTokens: GetSwappableTokensResponse['tokens'] | undefined,
  portfolioBalancesById?: Record<string, PortfolioBalance>,
  graphQLLogoUrlById?: Record<string, string | undefined>,
): TokenOption[] | undefined {
  return useMemo(() => {
    if (!bridgingTokens) {
      return undefined
    }

    // We sort the tokens by chain in the same order chains in the network selector
    const chainOrder = ALL_CHAIN_IDS
    const sortedBridgingTokens = [...bridgingTokens].sort((a, b) => {
      if (!a || !b) {
        return 0
      }
      const chainIdA = mapTradingApiChainIdToUniverseChainId(a.chainId)
      const chainIdB = mapTradingApiChainIdToUniverseChainId(b.chainId)
      if (!chainIdA || !chainIdB) {
        return 0
      }
      return chainOrder.indexOf(chainIdA) - chainOrder.indexOf(chainIdB)
    })

    return sortedBridgingTokens
      .map((token) => {
        const chainId = mapTradingApiChainIdToUniverseChainId(token.chainId)
        const validInput = token.address && token.chainId
        if (!chainId || !validInput) {
          return undefined
        }

        const isNative = token.address === NATIVE_ADDRESS_FOR_TRADING_API
        const currencyId = isNative
          ? buildNativeCurrencyId(chainId)
          : buildCurrencyId(chainId, token.address)

        // 增加错误处理，确保 createEmptyTokenOptionFromBridgingToken 失败时不会影响整个数组
        try {
          const emptyTokenOption = createEmptyTokenOptionFromBridgingToken(token)
          if (!emptyTokenOption) {
            // 只在调试模式下记录警告，避免生产环境中的噪音
            if (process.env.NODE_ENV === 'development') {
              getLogger().debug(
                'bridging/hooks/tokens.ts',
                'useBridgingTokensToTokenOptions',
                'Failed to create empty token option from bridging token',
                {
                  tags: {
                    file: 'bridging/hooks/tokens.ts',
                    function: 'useBridgingTokensToTokenOptions',
                  },
                  extra: {
                    token: { chainId: token.chainId, address: token.address, symbol: token.symbol },
                  },
                },
              )
            }
            return undefined
          }

          const portfolioBalance = portfolioBalancesById?.[currencyId.toLowerCase()]
          const graphQLLogoUrl = graphQLLogoUrlById?.[currencyId.toLowerCase()]
          // Ensure finalLogoUrl is Maybe<string> (string | null | undefined)
          // Use nullish coalescing to preserve null values from CurrencyInfo
          // graphQLLogoUrl is string | undefined, so we need to convert undefined to null for consistency
          const finalLogoUrl: string | null | undefined =
            emptyTokenOption.currencyInfo.logoUrl ??
            portfolioBalance?.currencyInfo.logoUrl ??
            (graphQLLogoUrl !== undefined ? graphQLLogoUrl : null)

          if (process.env.NODE_ENV === 'development') {
            getLogger().debug(
              'bridging/hooks/tokens.ts',
              'useBridgingTokensToTokenOptions',
              'Final logoUrl resolution',
              {
                tags: {
                  file: 'bridging/hooks/tokens.ts',
                  function: 'useBridgingTokensToTokenOptions',
                },
                extra: {
                  currencyId: currencyId.toLowerCase(),
                  symbol: token.symbol,
                  chainId: token.chainId,
                  address: token.address,
                  emptyTokenOptionLogoUrl: emptyTokenOption.currencyInfo.logoUrl,
                  portfolioLogoUrl: portfolioBalance?.currencyInfo.logoUrl,
                  graphQLLogoUrl,
                  finalLogoUrl,
                },
              },
            )
          }

          // Construct CurrencyInfo with explicit type to ensure logoUrl is Maybe<string>
          const baseCurrencyInfo = portfolioBalance
            ? portfolioBalance.currencyInfo
            : emptyTokenOption.currencyInfo

          const currencyInfo: CurrencyInfo = {
            ...baseCurrencyInfo,
            logoUrl: finalLogoUrl,
          }

          const mergedTokenOption: TokenOption = portfolioBalance
            ? {
                type: OnchainItemListOptionType.Token,
                currencyInfo,
                quantity: portfolioBalance.quantity,
                balanceUSD: portfolioBalance.balanceUSD,
              }
            : {
                type: OnchainItemListOptionType.Token,
                currencyInfo,
                quantity: emptyTokenOption.quantity,
                balanceUSD: emptyTokenOption.balanceUSD,
              }

          return mergedTokenOption
        } catch (error) {
          getLogger().error('Error creating empty token option from bridging token', {
            tags: { file: 'bridging/hooks/tokens.ts', function: 'useBridgingTokensToTokenOptions' },
            extra: {
              token: { chainId: token.chainId, address: token.address, symbol: token.symbol },
              error,
            },
          })
          return undefined
        }
      })
      .filter((tokenOption): tokenOption is TokenOption => tokenOption !== undefined)
  }, [bridgingTokens, portfolioBalancesById, graphQLLogoUrlById])
}
