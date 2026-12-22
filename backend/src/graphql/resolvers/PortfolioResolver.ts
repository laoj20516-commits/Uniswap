/**
 * Portfolio Resolver
 *
 * Resolves Portfolio, TokenBalance, and TokenProjectMarket by fetching data from local
 * data sources and transforming it to match the frontend's expected schema format.
 *
 * Resolver signatures aligned with MutationResolver / NetworkFeeResolver: (parent, args, context, info?).
 */

import { isAddress } from '@ethersproject/address'
import { getNativeDisplayByChainId } from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { Currency, HistoryDuration, Maybe } from '../../types/graphql.js'
import {
  Currency as CurrencyEnum,
  GraphQLTypename,
  HistoryDuration as HistoryDurationEnum,
  NftMarketplace,
  TokenStandard,
} from '../../types/graphql.js'
import { shouldProbeRpcInLocalAnvilExclusiveMode } from '../../utils/localAnvilExclusiveRpc.js'
import { getLogger } from '../../utils/logger.js'
import { raceAgainstDeadline } from '../../utils/rpcOperationTimeout.js'
import {
  getTokenFullyDilutedValuation,
  getTokenMarketCap,
  getTokenMarketData,
  getTokenPriceHighLow,
  getTokenPriceHistory,
  getTokenPricePercentChange,
} from '../services/tokenMarketService.js'
import { getTokenProjectData, parseProjectId } from '../services/tokenProjectService.js'
import { AddressValidator } from '../utils/validation.js'
// ✅ 所有地址操作通过 AddressValidator 进行
import type { GraphQLResolveInfo } from 'graphql'
import type {
  Amount,
  LocalPortfolioDataSource,
  NFTAssetDataSourceStructure,
  NFTCollectionDataSourceStructure,
  PortfolioTokenBalance,
} from '../../types/dataSource.types.js'
import type {
  PortfolioAssetActivitiesArgs,
  PortfolioAssetActivitiesConnectionArgs,
  PortfolioTokensTotalDenominatedValueChangeArgs,
  TokenProjectMarketPriceHighLowArgs,
  TokenProjectMarketPriceHistoryArgs,
  TokenProjectMarketPricePercentChangeArgs,
} from '../../types/graphql.queries.js'
import type { ResolversParentTypes } from '../../types/graphql.resolvers.js'
import type { GraphQLContext } from '../server.js'
import type { PoolTransaction } from '../services/transactionsService.js'

/** TokenProjectMarket parent — use upstream fields only; optional nested `token` for markets-from-token paths. */
type TokenProjectMarketParent = ResolversParentTypes['TokenProjectMarket'] & {
  token?: ResolversParentTypes['Token'] | null | undefined
}

/** Portfolio parent may carry local row for field resolvers — not inventing fields via as-unknown. */
type PortfolioParentWithLocal = ResolversParentTypes['Portfolio'] & {
  portfolioData?: LocalPortfolioDataSource
}

import { GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS } from 'utilities/src/time/time.js'
import {
  generateTimestamp,
  getCurrentTimestamp,
  getCurrentUnixTimestamp,
} from '../../services/time-helpers/index.js'
import { getChainApolloClientOptionsFromContext } from '../chainApolloClientOptionsFromContext.js'
import type { PaginationArgs } from '../utils/pagination.js'
import { createConnection, createEmptyConnection } from '../utils/pagination.js'
import { probeErc20BalancesForChain } from '../utils/portfolioOnChainErc20BalanceFallback.js'
import { normalizePortfolioTokenBalancesForGraphQL } from '../utils/portfolioTokenBalanceNormalize.js'
import { getCachedForResolvedField } from '../utils/resolveFieldCache.js'
import type {
  TokenBalanceParent,
  TokenBalanceTokenResolverParent,
} from './portfolioResolverParentTypes.js'

/**
 * In exclusive local-Anvil mode, only eth_getBalance against the fork (loopback).
 * Public remotes for other chains hung QuickTokenBalancesWeb ~5s (Playwright diary).
 */
export function shouldProbeOnChainNativeBalance(chainId: number): boolean {
  return shouldProbeRpcInLocalAnvilExclusiveMode(chainId)
}

/**
 * Native getBalance ceiling for empty-portfolio fallback.
 * Must stay within interactive GraphQL SLA — a 12s wall made PortfolioBalances trip Slow Request
 * whenever Anvil/RPC was busy (Playwright diary ~12s).
 */
function resolveNativeBalanceFallbackTimeoutMs(): number {
  const fromEnv = Number.parseInt(process.env.PORTFOLIO_NATIVE_BALANCE_TIMEOUT_MS ?? '', 10)
  if (Number.isFinite(fromEnv) && fromEnv > 0) {
    return fromEnv
  }
  if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
    const approval = Number.parseInt(process.env.APPROVAL_ALLOWANCE_CHECK_TIMEOUT ?? '', 10)
    if (Number.isFinite(approval) && approval > 0) {
      return approval
    }
  }
  return GRAPHQL_INTERACTIVE_RESOLVER_SLA_MS
}

function createErrorContext(
  operation: string,
  params: Record<string, unknown>,
): Record<string, unknown> {
  return {
    operation,
    ...params,
    timestamp: String(generateTimestamp('unix')),
  }
}

/**
 * Helper function to log error with full context
 */
function logErrorWithContext(
  operation: string,
  error: unknown,
  context: Record<string, unknown>,
): void {
  const errorMessage = error instanceof Error ? error.message : String(error)
  const errorStack = error instanceof Error ? error.stack : undefined
  getLogger().error('PortfolioResolver', operation, errorMessage, {
    ...context,
    errorStack,
  })
}

/**
 * Helper function to safely parse and validate Float values
 * Prevents GraphQL "Float cannot represent non numeric value: NaN" errors
 */
function safeParseFloat(
  value: number | string | null | undefined,
  allowNegative = false,
): number | null {
  if (value === null || value === undefined) {
    return null
  }
  const numValue = typeof value === 'number' ? value : parseFloat(String(value))
  if (isNaN(numValue) || !isFinite(numValue)) {
    return null
  }
  if (!allowNegative && numValue < 0) {
    return null
  }
  return numValue
}

/**
 * Helper function to create Amount object with validation
 */
function createSafeAmount(
  amount:
    | {
        value: number | string | null | undefined
        currency: Currency | undefined
        id: string | undefined
      }
    | null
    | undefined,
  defaultId: string,
  defaultCurrency: Currency,
  allowNegative = false,
): ResolversParentTypes['Amount'] | null {
  if (!amount || amount.value === null || amount.value === undefined) {
    return null
  }
  const safeValue = safeParseFloat(amount.value, allowNegative)
  if (safeValue === null) {
    return null
  }
  return {
    id: amount.id || defaultId,
    value: safeValue,
    currency: amount.currency || defaultCurrency,
    __typename: GraphQLTypename.Amount,
  } as ResolversParentTypes['Amount']
}

/**
 * Helper function to validate chain from parsed project ID
 * Handles both Chain enum and numeric chainId
 */
async function validateChainFromProjectId(
  chain: Chain | undefined,
  chainStr: string | undefined,
  context: Record<string, unknown>,
  operation: string,
): Promise<Chain | null> {
  let validatedChain: Chain | undefined
  if (chain) {
    try {
      validatedChain = AddressValidator.validateChain(chain, 'chain')
    } catch (error) {
      // If chainStr is numeric, try to map chainId to Chain
      const chainId = parseInt(chainStr || '', 10)
      if (!isNaN(chainId)) {
        const mappedChain = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId')

        if (mappedChain) {
          validatedChain = mappedChain
        } else {
          getLogger().debug(`${operation}: Cannot map chainId to Chain`, {
            ...context,
            chainId,
          })
          return null
        }
      } else {
        getLogger().debug(`${operation}: Invalid chain format`, {
          ...context,
          chainStr,
        })
        return null
      }
    }
  }
  if (!validatedChain) {
    getLogger().debug(`${operation}: Cannot validate chain`, {
      ...context,
      chainStr,
    })
    return null
  }
  return validatedChain
}

/**
 * Helper function to extract and validate chain/address from token project
 * Returns null if validation fails
 */
async function extractChainAndAddressFromProject(
  tokenProject: { id: string; tokens?: Array<{ chain?: Chain }> | undefined } | null | undefined,
  context: Record<string, unknown>,
  operation: string,
): Promise<{ chain: Chain; address: string } | null> {
  if (!tokenProject || !tokenProject.id) {
    getLogger().debug(`${operation}: Missing tokenProject in parent`, context)
    return null
  }

  // Use unified parseProjectId function to extract chain and address from project ID
  const parsed = parseProjectId(
    tokenProject.id,
    undefined,
    tokenProject.tokens as Array<{ chain?: Chain }> | undefined,
  )

  if (!parsed) {
    getLogger().debug(`${operation}: Cannot parse project ID`, {
      ...context,
      projectId: tokenProject.id,
    })
    return null
  }

  const { chain, address, isSimpleProjectId, chainStr } = parsed

  // Handle simple project IDs - they cannot be used for price queries
  if (isSimpleProjectId || !chainStr || !address) {
    getLogger().debug(`${operation}: Missing chain or address`, {
      ...context,
      projectId: tokenProject.id,
      isSimpleProjectId,
      hasChain: !!chainStr,
      hasAddress: !!address,
    })
    return null
  }

  // Validate chain
  const validatedChain = await validateChainFromProjectId(
    chain,
    chainStr,
    { ...context, projectId: tokenProject.id },
    operation,
  )
  if (!validatedChain || !address) {
    getLogger().debug(`${operation}: Missing chain or address after validation`, {
      ...context,
      projectId: tokenProject.id,
    })
    return null
  }

  return { chain: validatedChain, address }
}

/**
 * Calculate total denominated value from token balances
 */
function calculateTotalDenominatedValue(tokenBalances: PortfolioTokenBalance[]): {
  value: number
  currency: Currency
} {
  let totalValue = 0
  let currency: Currency = CurrencyEnum.Usd

  if (!tokenBalances || tokenBalances.length === 0) {
    return { value: 0, currency }
  }

  for (const balance of tokenBalances) {
    if (balance.denominatedValue?.value != null) {
      const value =
        typeof balance.denominatedValue.value === 'number'
          ? balance.denominatedValue.value
          : parseFloat(String(balance.denominatedValue.value || 0))

      if (!isNaN(value) && isFinite(value)) {
        totalValue += value
        // Use the currency from the first balance (assuming all balances use the same currency)
        if (balance.denominatedValue.currency) {
          currency = balance.denominatedValue.currency
        }
      }
    }
  }

  return { value: totalValue, currency }
}

type PortfolioDataWithBalances = LocalPortfolioDataSource & {
  tokenBalances?: PortfolioTokenBalance[]
}

/**
 * Build native token balance row for on-chain fallback (quantity + provisional denominatedValue).
 */
async function buildNativeFallbackBalanceRow(params: {
  chainId: number
  ownerAddress: string
  balanceAmount: number
  portfolioChain?: Chain
  logContext: Record<string, unknown>
}): Promise<PortfolioTokenBalance | null> {
  const { chainId, ownerAddress, balanceAmount, portfolioChain, logContext } = params
  const nativeDisplay = getNativeDisplayByChainId(chainId)
  const isSolanaPortfolio = chainId === 101 || portfolioChain === ChainEnum.Solana
  const ownerForBalanceId = isSolanaPortfolio ? ownerAddress.trim() : ownerAddress.toLowerCase()
  const chain = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId') || portfolioChain
  if (!chain) {
    getLogger().debug(
      'PortfolioResolver',
      'tokens.nativeBalance',
      'Cannot resolve chain for native balance fallback',
      {
        chainId,
        portfolioChain,
      },
    )
    return null
  }
  const nativeTokenAddress = AddressValidator.getBackendNativeAddress(chain)
  let tokenProject: Awaited<ReturnType<typeof getTokenProjectData>> | null = null
  try {
    tokenProject = await getTokenProjectData(chain, nativeTokenAddress)
  } catch (projectErr) {
    getLogger().debug(
      'Portfolio.tokenBalances: getTokenProjectData failed for native fallback; continuing without project metadata',
      {
        ...logContext,
        chainId,
        chain,
        error: projectErr instanceof Error ? projectErr.message : String(projectErr),
      },
    )
  }
  let denominatedUsd = 0
  try {
    const { getPriceInUsdFromChainAndAddress } = await import('../services/currencyService.js')
    const priceUsd = await getPriceInUsdFromChainAndAddress(chain as ChainEnum, undefined)
    if (priceUsd != null && Number.isFinite(priceUsd) && priceUsd > 0) {
      denominatedUsd = balanceAmount * priceUsd
    }
  } catch {
    // leave denominatedUsd = 0 when price unavailable
  }

  return {
    id: `tokenBalance_${ownerForBalanceId}_${chainId}_${nativeTokenAddress}`,
    token: {
      id: `${chainId}:${nativeTokenAddress}`,
      chain,
      address: nativeTokenAddress,
      standard: TokenStandard.Native,
      symbol: nativeDisplay.symbol,
      name: nativeDisplay.name,
      decimals: nativeDisplay.decimals,
      project: tokenProject
        ? {
            id: tokenProject.id,
            name: tokenProject.name,
            logo: tokenProject.logo
              ? {
                  id: tokenProject.logo.id || tokenProject.logo.url || '',
                  url: tokenProject.logo.url,
                  __typename: GraphQLTypename.Image,
                }
              : undefined,
            logoUrl: tokenProject.logo?.url || undefined,
            isSpam: tokenProject.isSpam,
            safetyLevel: tokenProject.safetyLevel,
            spamCode:
              typeof tokenProject.spamCode === 'string'
                ? parseInt(tokenProject.spamCode) || null
                : typeof tokenProject.spamCode === 'number'
                ? tokenProject.spamCode
                : null,
          }
        : undefined,
    },
    quantity: balanceAmount.toString(),
    denominatedValue: {
      id: `amount_${ownerForBalanceId}_${chainId}_${nativeTokenAddress}`,
      value: denominatedUsd,
      currency: CurrencyEnum.Usd,
    },
    isHidden: false,
  }
}

/**
 * Probe native balance for one chain; returns 0–1 balance rows.
 */
async function probeNativeBalanceForChain(
  portfolioData: PortfolioDataWithBalances,
  chainId: number,
  ownerAddress: string,
  logContext: Record<string, unknown>,
): Promise<PortfolioTokenBalance[]> {
  const nativeDisplay = getNativeDisplayByChainId(chainId)
  const isSolanaPortfolio = chainId === 101 || portfolioData.chain === ChainEnum.Solana

  if (isSolanaPortfolio) {
    try {
      const { getSolanaNativeBalanceLamports } = await import('../services/solanaService.js')
      const lamports = await getSolanaNativeBalanceLamports(ownerAddress)
      if (lamports != null && lamports > 0) {
        const balanceAmount = lamports / Math.pow(10, nativeDisplay.decimals)
        const row = await buildNativeFallbackBalanceRow({
          chainId,
          ownerAddress,
          balanceAmount,
          portfolioChain: portfolioData.chain,
          logContext,
        })
        getLogger().debug('Portfolio.tokenBalances: Fetched Solana native balance as fallback', {
          ...logContext,
          chainId,
          balance: balanceAmount,
        })
        return row ? [row] : []
      }
    } catch (fallbackError) {
      getLogger().debug(
        'Portfolio.tokenBalances: Failed to fetch Solana native balance as fallback',
        {
          ...logContext,
          error: fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
        },
      )
    }
    return []
  }

  if (!isAddress(ownerAddress)) {
    getLogger().debug(
      'Portfolio.tokenBalances: Skipping EVM on-chain fallback (owner is not an EVM hex address)',
      {
        ...logContext,
        chainId,
      },
    )
    return []
  }

  try {
    if (!shouldProbeOnChainNativeBalance(chainId)) {
      getLogger().debug(
        'Portfolio.tokenBalances: Skipping remote native balance in exclusive Anvil mode',
        {
          ...logContext,
          chainId,
        },
      )
      return []
    }
    const { getRpcProviderByChainId } = await import('../../utils/rpc.js')
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      getLogger().debug(
        'Portfolio.tokenBalances: No RPC provider for chain; skipping native balance fallback',
        {
          ...logContext,
          chainId,
        },
      )
      return []
    }
    const balanceTimeoutMs = resolveNativeBalanceFallbackTimeoutMs()
    const nativeBalance = await raceAgainstDeadline(
      provider.getBalance(ownerAddress),
      balanceTimeoutMs,
      `getBalance timed out after ${balanceTimeoutMs}ms (chainId=${chainId})`,
    )
    if (nativeBalance && !nativeBalance.isZero()) {
      const balanceAmount =
        parseFloat(nativeBalance.toString()) / Math.pow(10, nativeDisplay.decimals)
      const row = await buildNativeFallbackBalanceRow({
        chainId,
        ownerAddress,
        balanceAmount,
        portfolioChain: portfolioData.chain,
        logContext,
      })
      getLogger().debug('Portfolio.tokenBalances: Fetched on-chain native balance as fallback', {
        ...logContext,
        chainId,
        balance: balanceAmount,
      })
      return row ? [row] : []
    }
    getLogger().debug('Portfolio.tokenBalances: Native balance zero; no on-chain fallback row', {
      ...logContext,
      chainId,
    })
  } catch (fallbackError) {
    getLogger().debug('Portfolio.tokenBalances: Failed to fetch on-chain balances as fallback', {
      ...logContext,
      chainId,
      error: fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
    })
  }
  return []
}

/**
 * Local balances + optional multi-chain native + curated ERC-20 Multicall3 fallback for
 * synthesized shells (Data API parity for commons). Mutates `portfolioData.tokenBalances`
 * and clears the fallback flag after one probe so sibling fields share the same rows.
 */
async function resolvePortfolioTokenBalancesWithNativeFallback(
  portfolioData: PortfolioDataWithBalances,
  logContext: Record<string, unknown>,
): Promise<PortfolioTokenBalance[]> {
  let tokenBalances = (portfolioData.tokenBalances || []) as PortfolioTokenBalance[]

  if (
    tokenBalances.length === 0 &&
    portfolioData.allowOnChainNativeBalanceFallback === true &&
    portfolioData.ownerAddress
  ) {
    const chainIds =
      Array.isArray(portfolioData.fallbackChainIds) && portfolioData.fallbackChainIds.length > 0
        ? [
            ...new Set(
              portfolioData.fallbackChainIds.filter((id) => typeof id === 'number' && id > 0),
            ),
          ]
        : typeof portfolioData.chainId === 'number' && portfolioData.chainId > 0
        ? [portfolioData.chainId]
        : []

    const ownerAddress = portfolioData.ownerAddress
    const balanceTimeoutMs = resolveNativeBalanceFallbackTimeoutMs()
    const settled = await Promise.all(
      chainIds.map(async (chainId) => {
        const [nativeRows, erc20Rows] = await Promise.all([
          probeNativeBalanceForChain(portfolioData, chainId, ownerAddress, logContext),
          probeErc20BalancesForChain({
            chainId,
            ownerAddress,
            logContext,
            timeoutMs: balanceTimeoutMs,
          }),
        ])
        return [...nativeRows, ...erc20Rows]
      }),
    )
    const collected: PortfolioTokenBalance[] = []
    for (const rows of settled) {
      if (rows.length > 0) {
        collected.push(...rows)
      }
    }
    tokenBalances = collected
    // One probe per GraphQL parent lifetime (sibling fields must not re-RPC).
    portfolioData.allowOnChainNativeBalanceFallback = false
  }

  tokenBalances = normalizePortfolioTokenBalancesForGraphQL(tokenBalances)
  portfolioData.tokenBalances = tokenBalances
  return tokenBalances
}

/**
 * Helper function to extract chain and address from token balance
 *
 * According to PortfolioTokenBalance type definition:
 * - token.chain is required (not optional)
 * - token.address is optional but preferred over parsing from token.id
 * - token.id is required and format is "chainId:address" or "chain:address"
 */
function extractChainAndAddress(
  balance: PortfolioTokenBalance,
): { chain: Chain; address: string } | null {
  // According to type definition, token and token.chain are required
  if (!balance.token || !balance.token.chain) {
    return null
  }

  const chain = balance.token.chain

  // Prefer token.address if available (more reliable)
  if (balance.token.address) {
    // For Solana, don't lowercase the address (it's Base58, case-sensitive)
    const address =
      chain === ChainEnum.Solana ? balance.token.address : balance.token.address.toLowerCase()
    return { chain, address }
  }

  // Fallback: Extract address from token.id (format: "chainId:address" or "chain:address")
  if (!balance.token.id) {
    return null
  }

  const tokenIdParts = balance.token.id.split(':')
  if (tokenIdParts.length < 2) {
    return null
  }

  // For Solana, don't lowercase the address (it's Base58, case-sensitive)
  const address = chain === ChainEnum.Solana ? tokenIdParts[1] : tokenIdParts[1].toLowerCase()

  return { chain, address }
}

/**
 * Calculate historical value for a single token balance
 *
 * According to PortfolioTokenBalance type definition:
 * - denominatedValue is required (not optional)
 * - denominatedValue.value is required and is a number
 */
async function calculateTokenHistoricalValue(
  balance: PortfolioTokenBalance,
  chain: Chain,
  address: string,
  duration: HistoryDuration,
  currency: Currency,
): Promise<number | null> {
  try {
    // Get current price
    const currentMarketData = await getTokenMarketData(chain, address, currency)
    const currentPrice = currentMarketData?.price?.value
    if (!currentPrice || isNaN(currentPrice) || !isFinite(currentPrice) || currentPrice <= 0) {
      return null
    }

    // According to type definition, denominatedValue is required
    // denominatedValue.value is required and is a number
    const currentValue = balance.denominatedValue.value

    if (!currentValue || isNaN(currentValue) || !isFinite(currentValue) || currentValue <= 0) {
      return null
    }

    // Get historical price using price percent change (more efficient)
    const pricePercentChange = await getTokenPricePercentChange(chain, address, duration, currency)

    let historicalPrice: number | null = null
    if (
      pricePercentChange &&
      pricePercentChange.value !== null &&
      !isNaN(pricePercentChange.value)
    ) {
      // Calculate historical price from current price and percent change
      // percentChange = ((current - historical) / historical) * 100
      // historical = current / (1 + percentChange / 100)
      const percentChange = pricePercentChange.value
      const denominator = 1 + percentChange / 100
      if (denominator !== 0 && isFinite(denominator) && denominator > 0) {
        historicalPrice = currentPrice / denominator
        if (!historicalPrice || historicalPrice <= 0 || !isFinite(historicalPrice)) {
          historicalPrice = null
        }
      }
    }

    // If price percent change is not available, try to get price history
    if (historicalPrice === null) {
      try {
        const priceHistory = await getTokenPriceHistory(chain, address, duration, currency)
        if (priceHistory && priceHistory.length > 0) {
          // Get the oldest price (first in sorted history)
          const sortedHistory = [...priceHistory].sort((a, b) => a.timestamp - b.timestamp)
          const oldestPricePoint = sortedHistory[0]

          if (oldestPricePoint && oldestPricePoint.value > 0 && isFinite(oldestPricePoint.value)) {
            historicalPrice = oldestPricePoint.value
          }
        }
      } catch (error) {
        // If price history fetch fails, return null for this token
        getLogger().debug(
          `PortfolioResolver: Failed to get price history for ${chain}:${address}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        )
        return null
      }
    }

    if (!historicalPrice || historicalPrice <= 0 || !isFinite(historicalPrice)) {
      return null
    }

    // Calculate historical value = current value * (historical price / current price)
    const historicalValue = currentValue * (historicalPrice / currentPrice)
    if (!isNaN(historicalValue) && isFinite(historicalValue) && historicalValue >= 0) {
      return historicalValue
    }

    return null
  } catch (error) {
    getLogger().debug(
      `PortfolioResolver: Error calculating historical value for ${chain}:${address}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
    return null
  }
}

/**
 * Calculate value change over a duration
 *
 * This function calculates the portfolio value change by:
 * 1. Getting current total value from tokenBalances
 * 2. Getting historical prices for each token at the duration point (in parallel)
 * 3. Calculating historical total value
 * 4. Computing absolute and percentage changes
 */
async function calculateValueChange(
  tokenBalances: PortfolioTokenBalance[],
  duration: HistoryDuration,
): Promise<{
  absolute: { value: number; currency: Currency } | null
  percentage: { value: number; currency: Currency } | null
} | null> {
  if (!tokenBalances || tokenBalances.length === 0) {
    return null
  }

  try {
    // Calculate current total value
    const currentTotal = calculateTotalDenominatedValue(tokenBalances)
    if (currentTotal.value <= 0) {
      return null
    }

    const currency = currentTotal.currency

    // Process token balances in parallel for better performance
    // Use Promise.allSettled to handle individual failures gracefully
    // According to PortfolioTokenBalance type definition:
    // - token is required
    // - token.id is required
    // - token.chain is required
    // - denominatedValue is required
    const historicalValuePromises = tokenBalances.map(async (balance) => {
      // Type guard: ensure required fields exist
      if (!balance.token?.id || !balance.token?.chain || !balance.denominatedValue) {
        return null
      }

      const chainAndAddress = extractChainAndAddress(balance)
      if (!chainAndAddress) {
        return null
      }

      const { chain, address } = chainAndAddress
      return calculateTokenHistoricalValue(balance, chain, address, duration, currency)
    })

    const historicalValueResults = await Promise.allSettled(historicalValuePromises)

    // Sum up valid historical values
    let historicalTotal = 0
    let validTokensCount = 0

    for (const result of historicalValueResults) {
      if (
        result.status === 'fulfilled' &&
        result.value !== null &&
        !isNaN(result.value) &&
        isFinite(result.value) &&
        result.value >= 0
      ) {
        historicalTotal += result.value
        validTokensCount++
      }
    }

    // If we couldn't get historical data for any tokens, return null
    if (validTokensCount === 0 || historicalTotal <= 0) {
      return null
    }

    // Calculate changes
    const absoluteChange = currentTotal.value - historicalTotal
    const percentageChange =
      historicalTotal > 0 ? ((currentTotal.value - historicalTotal) / historicalTotal) * 100 : 0

    // Validate results
    if (
      isNaN(absoluteChange) ||
      !isFinite(absoluteChange) ||
      isNaN(percentageChange) ||
      !isFinite(percentageChange)
    ) {
      return null
    }

    return {
      absolute: {
        value: absoluteChange,
        currency: currentTotal.currency,
      },
      percentage: {
        value: percentageChange,
        currency: currentTotal.currency,
      },
    }
  } catch (error) {
    getLogger().debug(
      `PortfolioResolver: Error calculating value change: ${
        error instanceof Error ? error.message : String(error)
      }`,
    )
    return null
  }
}

type PortfolioAssetActivityParent = ResolversParentTypes['Portfolio'] & {
  portfolioData: LocalPortfolioDataSource & { tokenBalances?: PortfolioTokenBalance[] }
}

async function loadMergedSortedPortfolioAssetActivities(
  parent: PortfolioAssetActivityParent,
  options: {
    ownerAddress: string
    chains?: Chain[] | null
    includeOffChain: boolean
    offRampTransactionIDs?: string[] | null
    onRampTransactionIDs?: string[] | null
    txFetchFirst: number
  },
  logContext: Record<string, unknown>,
  graphQLContext: GraphQLContext,
): Promise<{
  activities: ResolversParentTypes['AssetActivity'][]
  poolCount: number
  rampCount: number
}> {
  const { convertPoolTransactionsToAssetActivities, sortAssetActivitiesNewestFirst } = await import(
    '../services/assetActivityService.js'
  )

  let poolActivities: ResolversParentTypes['AssetActivity'][] = []

  const tokenBalances = (parent.portfolioData.tokenBalances || []) as PortfolioTokenBalance[]
  const tokenAddresses = tokenBalances
    .map((balance) => {
      const chainAndAddress = extractChainAndAddress(balance)
      return chainAndAddress
        ? { chain: chainAndAddress.chain, address: chainAndAddress.address }
        : null
    })
    .filter((item): item is { chain: Chain; address: string } => item !== null)

  const chainFilter = options.chains ?? []
  const filteredTokenAddresses =
    chainFilter.length > 0
      ? tokenAddresses.filter((item) => chainFilter.includes(item.chain))
      : tokenAddresses

  if (filteredTokenAddresses.length > 0) {
    const { getTokenTransactions } = await import('../services/transactionsService.js')
    const { ProtocolVersion } = await import('../../types/graphql.js')
    const clientOpts = getChainApolloClientOptionsFromContext(graphQLContext)

    const allTransactions = await Promise.all(
      filteredTokenAddresses.map(async ({ chain, address }) => {
        try {
          const [v2Txs, v3Txs, v4Txs] = await Promise.all([
            getTokenTransactions(
              chain,
              address,
              ProtocolVersion.V2,
              { first: options.txFetchFirst },
              clientOpts,
            ).catch(() => []),
            getTokenTransactions(
              chain,
              address,
              ProtocolVersion.V3,
              { first: options.txFetchFirst },
              clientOpts,
            ).catch(() => []),
            getTokenTransactions(
              chain,
              address,
              ProtocolVersion.V4,
              { first: options.txFetchFirst },
              clientOpts,
            ).catch(() => []),
          ])
          const relevantTxs = [...v2Txs, ...v3Txs, ...v4Txs].filter((tx: PoolTransaction) => {
            return tx.account && tx.account.toLowerCase() === options.ownerAddress.toLowerCase()
          })
          return relevantTxs
        } catch (error) {
          getLogger().debug(
            `Portfolio.assetActivities: Error fetching transactions for ${chain}:${address}`,
            {
              ...logContext,
              error: error instanceof Error ? error.message : String(error),
            },
          )
          return []
        }
      }),
    )

    const flattenedTransactions = allTransactions.flat().sort((a, b) => {
      const timestampA = a.timestamp || 0
      const timestampB = b.timestamp || 0
      return timestampB - timestampA
    })

    poolActivities = convertPoolTransactionsToAssetActivities(flattenedTransactions)
  }

  let rampActivities: ResolversParentTypes['AssetActivity'][] = []
  if (
    options.includeOffChain &&
    (options.offRampTransactionIDs?.length || options.onRampTransactionIDs?.length)
  ) {
    if (options.offRampTransactionIDs?.length) {
      const { fetchOffRampActivities } = await import('../services/assetActivityRampService.js')
      rampActivities = await fetchOffRampActivities(
        options.offRampTransactionIDs,
        options.ownerAddress,
      )
    }
  }

  const activities = sortAssetActivitiesNewestFirst([...poolActivities, ...rampActivities])
  return { activities, poolCount: poolActivities.length, rampCount: rampActivities.length }
}

export const PortfolioResolvers = {
  Portfolio: {
    /**
     * Resolve Portfolio.id field
     * Signature aligned: (parent, args, context, info).
     */
    id: (
      parent: PortfolioParentWithLocal,
      _args: unknown,
      context: GraphQLContext,
      info?: GraphQLResolveInfo,
    ) => {
      if (info) {
        const cached = getCachedForResolvedField<ResolversParentTypes['Portfolio']['id']>(
          info,
          context.cacheDataSource,
          parent,
        )
        if (cached != null) {
          return cached
        }
      }
      return parent.portfolioData?.id || parent.id || `portfolio_${getCurrentTimestamp()}`
    },

    /**
     * Resolve Portfolio.ownerAddress field
     */
    ownerAddress: (
      parent: PortfolioParentWithLocal,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ) => {
      return parent.portfolioData?.ownerAddress || parent.ownerAddress || ''
    },

    /**
     * Resolve Portfolio.tokensTotalDenominatedValue field
     * Calculates the sum of all token balances' denominated values
     */
    tokensTotalDenominatedValue: async (
      parent: ResolversParentTypes['Portfolio']['tokensTotalDenominatedValue'] & {
        portfolioData: LocalPortfolioDataSource & { tokenBalances?: PortfolioTokenBalance[] }
      },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ) => {
      const context = createErrorContext('Portfolio.tokensTotalDenominatedValue', {
        portfolioId: parent.portfolioData.id || undefined,
        ownerAddress: parent.portfolioData.ownerAddress || undefined,
        args: {
          currency: parent.portfolioData.totalValueUSD?.currency || CurrencyEnum.Usd,
        },
      })
      try {
        // Same resolve path as tokenBalances (incl. multi-chain native fallback) so header USD
        // matches Tokens tab — sibling fields must not read empty local shells only.
        const tokenBalances = await resolvePortfolioTokenBalancesWithNativeFallback(
          parent.portfolioData,
          context,
        )
        const totalValue = calculateTotalDenominatedValue(tokenBalances)

        return {
          id: `${parent.portfolioData.id}:totalValue:${
            totalValue.currency
          }:${getCurrentTimestamp()}`,
          value: totalValue.value,
          currency: totalValue.currency as Currency,
          __typename: GraphQLTypename.Amount,
        } as ResolversParentTypes['Portfolio']['tokensTotalDenominatedValue']
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('Portfolio.tokensTotalDenominatedValue', error, context)
          return null
        }
        logErrorWithContext('Portfolio.tokensTotalDenominatedValue', error, context)
        return null
      }
    },

    /**
     * Resolve Portfolio.tokensTotalDenominatedValueChange field
     * Calculates the change in total value over a duration
     */
    tokensTotalDenominatedValueChange: async (
      parent: ResolversParentTypes['Portfolio']['tokensTotalDenominatedValueChange'] & {
        portfolioData: LocalPortfolioDataSource & { tokenBalances?: PortfolioTokenBalance[] }
      },
      args: PortfolioTokensTotalDenominatedValueChangeArgs,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ) => {
      const { duration } = args
      const context = createErrorContext('Portfolio.tokensTotalDenominatedValueChange', {
        portfolioId: parent.portfolioData.id || undefined,
        ownerAddress: parent.portfolioData.ownerAddress || undefined,
        duration,
        args: {
          currency: parent.portfolioData.totalValueUSD?.currency || CurrencyEnum.Usd,
        },
      })

      try {
        const tokenBalances = (parent.portfolioData.tokenBalances || []) as PortfolioTokenBalance[]
        const change = await calculateValueChange(tokenBalances, duration as HistoryDuration)

        if (change) {
          return {
            id: `${parent.portfolioData.id}:valueChange:${duration}:${
              change.absolute?.currency
            }:${getCurrentTimestamp()}`,
            absolute: change.absolute
              ? ({
                  id: `${parent.portfolioData.id}:valueChange:${duration}:absolute:${
                    change.absolute?.currency
                  }:${getCurrentTimestamp()}`,
                  value:
                    typeof change.absolute.value === 'number'
                      ? change.absolute.value
                      : parseFloat(String(change.absolute.value || 0)),
                  currency: change.absolute.currency as Currency,
                  __typename: GraphQLTypename.Amount,
                } as Amount)
              : null,
            percentage: change.percentage
              ? ({
                  id: `${parent.portfolioData.id}:valueChange:${duration}:percentage:${
                    change.percentage?.currency
                  }:${getCurrentTimestamp()}`,
                  value:
                    typeof change.percentage.value === 'number'
                      ? change.percentage.value
                      : parseFloat(String(change.percentage.value || 0)),
                  currency: change.percentage.currency as Currency,
                  __typename: GraphQLTypename.Amount,
                } as Amount)
              : null,
            __typename: GraphQLTypename.AmountChange,
          } as ResolversParentTypes['Portfolio']['tokensTotalDenominatedValueChange']
        }

        return null
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('Portfolio.tokensTotalDenominatedValueChange', error, context)
          return null
        }
        logErrorWithContext('Portfolio.tokensTotalDenominatedValueChange', error, context)
        return null
      }
    },

    /**
     * Resolve Portfolio.tokenBalances field
     * Returns token balances from local data, with on-chain fallback if local data is empty
     */
    tokenBalances: async (
      parent: ResolversParentTypes['Portfolio']['tokenBalances'] & {
        portfolioData: LocalPortfolioDataSource & { tokenBalances?: PortfolioTokenBalance[] }
      },
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ) => {
      const context = createErrorContext('Portfolio.tokenBalances', {
        portfolioId: parent.portfolioData.id || undefined,
        ownerAddress: parent.portfolioData.ownerAddress || undefined,
        args: {
          currency: parent.portfolioData.totalValueUSD?.currency || CurrencyEnum.Usd,
        },
      })

      try {
        const tokenBalances = await resolvePortfolioTokenBalancesWithNativeFallback(
          parent.portfolioData,
          context,
        )

        // Return token balances with portfolioData attached for nested resolvers.
        // Local PortfolioTokenBalance.quantity is string; GraphQL TokenBalance.quantity is Maybe<Float>.
        return tokenBalances.map((balance: PortfolioTokenBalance) => {
          const parsedQuantity = parseFloat(String(balance.quantity))
          const quantity = Number.isFinite(parsedQuantity) ? parsedQuantity : undefined
          return {
            id: balance.id,
            token: balance.token as ResolversParentTypes['Token'],
            quantity,
            denominatedValue: balance.denominatedValue as ResolversParentTypes['Amount'],
            isHidden: balance.isHidden ?? false, // Ensure default value is false if undefined
            blockNumber: balance.blockNumber ?? undefined,
            blockTimestamp: balance.blockTimestamp ?? undefined,
            tokenProjectMarket:
              balance.tokenProjectMarket as ResolversParentTypes['TokenProjectMarket'],
            ownerAddress: parent.portfolioData.ownerAddress || undefined,
            portfolioData: parent.portfolioData, // Attach portfolioData for nested resolvers
            __typename: GraphQLTypename.TokenBalance,
          } as TokenBalanceTokenResolverParent
        })
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('Portfolio.tokenBalances', error, context)
          return []
        }
        logErrorWithContext('Portfolio.tokenBalances', error, context)
        return []
      }
    },

    /**
     * Resolve Portfolio.assetActivities field
     * Returns asset activities (transactions) for the portfolio
     */
    assetActivities: async (
      parent: PortfolioAssetActivityParent,
      args: PortfolioAssetActivitiesArgs,
      graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['AssetActivity'][]>> => {
      const {
        page = 1,
        pageSize = 25,
        includeOffChain = false,
        chains,
        includeBridging = false,
        offRampTransactionIDs,
        onRampTransactionIDs,
      } = args
      const context = createErrorContext('Portfolio.assetActivities', {
        portfolioId: parent.portfolioData.id || undefined,
        ownerAddress: parent.portfolioData.ownerAddress || undefined,
        page,
        pageSize,
        includeOffChain,
        chains: chains as Chain[] | undefined,
        includeBridging,
      })

      try {
        const ownerAddress = parent.portfolioData.ownerAddress
        if (!ownerAddress) {
          getLogger().debug('Portfolio.assetActivities: No owner address', context)
          return []
        }

        const { paginateAssetActivitiesWithValidDetails, resolveAssetActivityTxFetchFirst } =
          await import('../services/assetActivityService.js')

        const txFetchFirst = resolveAssetActivityTxFetchFirst(page, pageSize)
        const tokenBalances = (parent.portfolioData.tokenBalances || []) as PortfolioTokenBalance[]
        const tokenAddresses = tokenBalances
          .map((balance) => {
            const chainAndAddress = extractChainAndAddress(balance)
            return chainAndAddress
              ? { chain: chainAndAddress.chain, address: chainAndAddress.address }
              : null
          })
          .filter((item): item is { chain: Chain; address: string } => item !== null)
        const filteredTokenAddresses =
          chains && chains.length > 0
            ? tokenAddresses.filter((item) => chains.includes(item.chain))
            : tokenAddresses

        const {
          activities: allActivities,
          poolCount,
          rampCount,
        } = await loadMergedSortedPortfolioAssetActivities(
          parent,
          {
            ownerAddress,
            chains: chains as Chain[] | undefined,
            includeOffChain,
            offRampTransactionIDs: offRampTransactionIDs ?? undefined,
            onRampTransactionIDs: onRampTransactionIDs ?? undefined,
            txFetchFirst,
          },
          context,
          graphQLContext,
        )

        const assetActivities = paginateAssetActivitiesWithValidDetails(
          allActivities,
          page,
          pageSize,
        )

        getLogger().debug('Portfolio.assetActivities: Returning activities', {
          ...context,
          poolCount,
          rampCount,
          mergedCount: allActivities.length,
          paginatedCount: assetActivities.length,
          txFetchFirst: filteredTokenAddresses.length > 0 ? txFetchFirst : undefined,
        })

        return assetActivities
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('Portfolio.assetActivities', error, context)
          return []
        }
        logErrorWithContext('Portfolio.assetActivities', error, context)
        return []
      }
    },

    assetActivitiesConnection: async (
      parent: PortfolioAssetActivityParent,
      args: PortfolioAssetActivitiesConnectionArgs,
      graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['AssetActivityConnection']> => {
      const {
        after,
        first,
        includeOffChain = false,
        chains,
        includeBridging = false,
        offRampTransactionIDs,
        onRampTransactionIDs,
      } = args
      const context = createErrorContext('Portfolio.assetActivitiesConnection', {
        portfolioId: parent.portfolioData.id || undefined,
        ownerAddress: parent.portfolioData.ownerAddress || undefined,
        after: after ?? undefined,
        first: first ?? undefined,
        includeOffChain,
        chains: chains as Chain[] | undefined,
        includeBridging,
      })

      const emptyConnection = (): ResolversParentTypes['AssetActivityConnection'] =>
        createEmptyConnection<
          ResolversParentTypes['AssetActivity']
        >() as ResolversParentTypes['AssetActivityConnection']

      try {
        const ownerAddress = parent.portfolioData.ownerAddress
        if (!ownerAddress) {
          getLogger().debug('Portfolio.assetActivitiesConnection: No owner address', context)
          return emptyConnection()
        }

        const {
          paginateAssetActivitiesConnectionWithValidDetails,
          resolveAssetActivityConnectionTxFetchFirst,
        } = await import('../services/assetActivityService.js')

        const firstNorm = first ?? 25
        const txFetchFirst = resolveAssetActivityConnectionTxFetchFirst(firstNorm, Boolean(after))
        const tokenBalances = (parent.portfolioData.tokenBalances || []) as PortfolioTokenBalance[]
        const tokenAddresses = tokenBalances
          .map((balance) => {
            const chainAndAddress = extractChainAndAddress(balance)
            return chainAndAddress
              ? { chain: chainAndAddress.chain, address: chainAndAddress.address }
              : null
          })
          .filter((item): item is { chain: Chain; address: string } => item !== null)
        const filteredTokenAddresses =
          chains && chains.length > 0
            ? tokenAddresses.filter((item) => chains.includes(item.chain))
            : tokenAddresses

        const {
          activities: allActivities,
          poolCount,
          rampCount,
        } = await loadMergedSortedPortfolioAssetActivities(
          parent,
          {
            ownerAddress,
            chains: chains as Chain[] | undefined,
            includeOffChain,
            offRampTransactionIDs: offRampTransactionIDs ?? undefined,
            onRampTransactionIDs: onRampTransactionIDs ?? undefined,
            txFetchFirst,
          },
          context,
          graphQLContext,
        )

        const { edges, pageInfo } = paginateAssetActivitiesConnectionWithValidDetails(
          allActivities,
          {
            after,
            first: firstNorm,
          },
        )

        getLogger().debug('Portfolio.assetActivitiesConnection: Returning connection', {
          ...context,
          poolCount,
          rampCount,
          mergedCount: allActivities.length,
          edgeCount: edges.length,
          txFetchFirst: filteredTokenAddresses.length > 0 ? txFetchFirst : undefined,
        })

        return {
          pageInfo: {
            hasPreviousPage: pageInfo.hasPreviousPage,
            hasNextPage: pageInfo.hasNextPage,
            startCursor: pageInfo.startCursor,
            endCursor: pageInfo.endCursor,
          },
          edges: edges.map((e) => ({
            cursor: e.cursor,
            node: e.node,
          })),
        } as ResolversParentTypes['AssetActivityConnection']
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('Portfolio.assetActivitiesConnection', error, context)
          return emptyConnection()
        }
        logErrorWithContext('Portfolio.assetActivitiesConnection', error, context)
        return emptyConnection()
      }
    },

    /**
     * Resolve Portfolio.nftBalances field
     * Returns paginated NFT balances (NftBalanceConnection) for the portfolio owner
     */
    nftBalances: async (
      parent: ResolversParentTypes['Portfolio']['nftBalances'] & {
        portfolioData: LocalPortfolioDataSource & {
          tokenBalances?: PortfolioTokenBalance[]
          nftCollections?: NFTCollectionDataSourceStructure[]
        }
      },
      args: PaginationArgs & { chain?: unknown; filter?: unknown },
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['NftBalanceConnection']> => {
      const context = createErrorContext('Portfolio.nftBalances', {
        portfolioId: parent.portfolioData.id || undefined,
        ownerAddress: parent.portfolioData.ownerAddress || undefined,
      })

      try {
        const ownerAddress = parent.portfolioData.ownerAddress
        if (!ownerAddress) {
          getLogger().debug('Portfolio.nftBalances: No owner address', context)
          return createEmptyConnection<
            ResolversParentTypes['NftBalance']
          >() as ResolversParentTypes['NftBalanceConnection']
        }

        // Get portfolio chain (if available) or try all chains
        const portfolioChain = parent.portfolioData.chain
        const chainsToCheck = portfolioChain
          ? [portfolioChain]
          : [
              ChainEnum.Ethereum,
              ChainEnum.Polygon,
              ChainEnum.Base,
              ChainEnum.Arbitrum,
              ChainEnum.Optimism,
            ]

        // Import localDataService dynamically to avoid circular dependencies
        const { getLocalNftsByChain } = await import('../services/localDataService.js')

        // Fetch NFTs from all relevant chains in parallel
        const allNfts = await Promise.all(
          chainsToCheck.map(async (chain: Chain) => {
            try {
              const nfts = getLocalNftsByChain(chain) as NFTAssetDataSourceStructure[]
              // Filter NFTs by owner address
              return nfts.filter((nft: NFTAssetDataSourceStructure) => {
                const nftOwner = nft.ownerAddress || nft.owner
                return (
                  nftOwner &&
                  typeof nftOwner === 'string' &&
                  nftOwner.toLowerCase() === ownerAddress.toLowerCase()
                )
              })
            } catch (error) {
              getLogger().debug(`Portfolio.nftBalances: Error fetching NFTs for chain ${chain}`, {
                ...context,
                chain,
                error: error instanceof Error ? error.message : String(error),
              })
              return []
            }
          }),
        )

        // Flatten and group NFTs by collection and tokenId
        const flattenedNfts = allNfts.flat()
        const nftBalanceMap = new Map<
          string,
          {
            id: string
            ownedAsset: ResolversParentTypes['NftAsset']
            listedMarketplaces: string[]
            lastPrice: { timestamp: number; value: number; currency: Currency } | null
            listingFees: Array<{ id: string; payoutAddress: string; basisPoints: number }>
            quantity: number
          }
        >()

        // Process each NFT from local data
        for (const nft of flattenedNfts) {
          // Create a unique key for this NFT (collection + tokenId)
          const collectionId = nft.collection?.id || ''
          const tokenId = nft.tokenId || nft.id || ''
          const key = `${collectionId}:${tokenId}`

          if (!key || key === ':') {
            continue
          }

          // Get or create balance entry
          let balance = nftBalanceMap.get(key)
          if (!balance) {
            // Extract last price from collection floor price (if available)
            let lastPrice: { timestamp: number; value: number; currency: Currency } | null = null
            const collection = nft.collection as NFTCollectionDataSourceStructure | undefined
            if (
              collection?.floorPrice?.value !== undefined &&
              collection.floorPrice.value !== null
            ) {
              const priceValue = collection.floorPrice.value
              const priceCurrency = (collection.floorPrice.currency || CurrencyEnum.Eth) as Currency
              const priceTimestamp = getCurrentUnixTimestamp() // Use current timestamp as floor price doesn't have timestamp

              const value =
                typeof priceValue === 'number' ? priceValue : parseFloat(String(priceValue || 0))
              if (!isNaN(value) && isFinite(value) && value >= 0) {
                lastPrice = {
                  timestamp: priceTimestamp,
                  value,
                  currency: priceCurrency,
                }
              }
            }

            // Extract listed marketplaces (from NFT data if available, otherwise empty array)
            const listedMarketplaces: string[] = []
            if (nft.listedMarketplaces && Array.isArray(nft.listedMarketplaces)) {
              listedMarketplaces.push(...nft.listedMarketplaces)
            } else if (nft.marketplace && typeof nft.marketplace === 'string') {
              listedMarketplaces.push(nft.marketplace)
            }

            // Extract listing fees (from NFT data if available, otherwise empty array)
            const listingFees: Array<{ id: string; payoutAddress: string; basisPoints: number }> =
              []
            if (nft.listingFees && Array.isArray(nft.listingFees)) {
              for (const fee of nft.listingFees) {
                if (fee && fee.payoutAddress && fee.basisPoints !== undefined) {
                  const basisPoints =
                    typeof fee.basisPoints === 'number'
                      ? fee.basisPoints
                      : parseInt(String(fee.basisPoints || 0), 10)
                  if (!isNaN(basisPoints) && isFinite(basisPoints)) {
                    listingFees.push({
                      id: `fee_${fee.payoutAddress}_${basisPoints}`,
                      payoutAddress: fee.payoutAddress,
                      basisPoints,
                    })
                  }
                }
              }
            }

            // Create owned asset object (ownerAddresses/owners for ERC-1155; ownerAddress deprecated)
            const ownedAsset: ResolversParentTypes['NftAsset'] = {
              id: nft.id || `${collectionId}:${tokenId}`,
              tokenId,
              name: nft.name || undefined,
              description: nft.description || undefined,
              imageUrl: nft.imageUrl || undefined,
              image: nft.image
                ? typeof nft.image === 'string'
                  ? { id: `${nft.id}_image`, url: nft.image }
                  : nft.image
                : undefined,
              animationUrl: nft.animationUrl || undefined,
              ownerAddress,
              ownerAddresses: ownerAddress ? [ownerAddress] : [],
              owners: ownerAddress ? [{ address: ownerAddress, quantity: 1 }] : [],
              chain: nft.chain || portfolioChain || ChainEnum.Ethereum,
              collection: nft.collection
                ? ({
                    id: nft.collection.id || collectionId,
                    collectionId: nft.collection.id || collectionId,
                    name: nft.collection.name || undefined,
                    imageUrl: nft.collection.imageUrl || undefined,
                    image: nft.collection.imageUrl
                      ? { id: `${nft.collection.id}_image`, url: nft.collection.imageUrl }
                      : undefined,
                  } as ResolversParentTypes['NftCollection'])
                : undefined,
              nftContract:
                nft.nftContract ||
                (nft.collection?.address
                  ? ({
                      id: `${nft.chain || portfolioChain || ChainEnum.Ethereum}:${
                        nft.collection.address
                      }`,
                      chain: nft.chain || portfolioChain || ChainEnum.Ethereum,
                      address: nft.collection.address,
                    } as ResolversParentTypes['NftContract'])
                  : undefined),
              isSpam: nft.isSpam || false,
            } as ResolversParentTypes['NftAsset']

            balance = {
              id: `nft_balance_${key}_${ownerAddress}`,
              ownedAsset,
              listedMarketplaces,
              lastPrice,
              listingFees,
              quantity: 1, // Default to 1, can be updated if quantity is provided
            }
            nftBalanceMap.set(key, balance)
          } else {
            // Increment quantity if same NFT is found multiple times
            balance.quantity += 1
          }
        }

        // Convert map to array and transform to NftBalance format
        const nftBalances: ResolversParentTypes['NftBalance'][] = Array.from(
          nftBalanceMap.values(),
        ).map((balance) => {
          return {
            id: balance.id,
            ownedAsset: balance.ownedAsset,
            listedMarketplaces: balance.listedMarketplaces
              .filter((m): m is NftMarketplace => {
                if (typeof m !== 'string') {
                  return false
                }
                const marketplaceValues = Object.values(NftMarketplace) as string[]
                return marketplaceValues.includes(m.toUpperCase())
              })
              .map((m) => (typeof m === 'string' ? m.toUpperCase() : m) as NftMarketplace),
            lastPrice: balance.lastPrice
              ? ({
                  id: `last_price_${balance.id}_${balance.lastPrice.currency}_${balance.lastPrice.timestamp}`,
                  timestamp: balance.lastPrice.timestamp,
                  value: balance.lastPrice.value,
                  currency: balance.lastPrice.currency,
                  __typename: GraphQLTypename.TimestampedAmount,
                } as ResolversParentTypes['TimestampedAmount'])
              : null,
            listingFees: balance.listingFees.map((fee) => ({
              id: fee.id,
              payoutAddress: fee.payoutAddress,
              basisPoints: fee.basisPoints,
              __typename: GraphQLTypename.NftFee,
            })) as ResolversParentTypes['NftFee'][],
            quantity: balance.quantity,
            __typename: GraphQLTypename.NftBalance,
          } as ResolversParentTypes['NftBalance']
        })

        getLogger().debug('Portfolio.nftBalances: Returning NFT balances', {
          ...context,
          count: nftBalances.length,
        })

        const connection = createConnection<ResolversParentTypes['NftBalance']>(
          nftBalances,
          {
            first: args.first ?? undefined,
            after: args.after ?? undefined,
            before: args.before ?? undefined,
            last: args.last ?? undefined,
          },
          100,
        )
        return connection as ResolversParentTypes['NftBalanceConnection']
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('Portfolio.nftBalances', error, context)
          return createEmptyConnection<
            ResolversParentTypes['NftBalance']
          >() as ResolversParentTypes['NftBalanceConnection']
        }
        logErrorWithContext('Portfolio.nftBalances', error, context)
        return createEmptyConnection<
          ResolversParentTypes['NftBalance']
        >() as ResolversParentTypes['NftBalanceConnection']
      }
    },
  },
}

export const TokenBalanceResolvers = {
  TokenBalance: {
    /**
     * Resolve TokenBalance.blockNumber field
     * Returns the block number when the balance was queried
     */
    blockNumber: (
      parent: TokenBalanceParent,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Maybe<number> => {
      return parent.blockNumber ?? undefined
    },

    /**
     * Resolve TokenBalance.blockTimestamp field
     * Returns the block timestamp when the balance was queried (Unix timestamp in seconds)
     */
    blockTimestamp: (
      parent: TokenBalanceParent,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Maybe<number> => {
      return parent.blockTimestamp ?? undefined
    },

    /**
     * Resolve TokenBalance.token field
     * Returns token information, potentially enriched with project and market data
     */
    token: async (
      parent: TokenBalanceTokenResolverParent,
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['Token']>> => {
      const context = createErrorContext('TokenBalance.token', {
        tokenBalanceId: parent.id,
        tokenId: parent.token?.id,
        ownerAddress: parent.portfolioData.ownerAddress || undefined,
        args: {
          currency: parent.portfolioData.totalValueUSD?.currency || CurrencyEnum.Usd,
        },
      })

      try {
        // Token data should already be in parent.token from local data
        if (parent.token && parent.token.id) {
          return parent.token
        }
        return undefined
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('TokenBalance.token', error, context)
          return undefined
        }
        logErrorWithContext('TokenBalance.token', error, context)
        return undefined
      }
    },

    /**
     * Resolve TokenBalance.tokenProjectMarket field
     * Gets token project market data for price changes
     */
    tokenProjectMarket: async (
      parent: TokenBalanceParent,
      args: { currency?: Currency },
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['TokenProjectMarket']>> => {
      const { currency = CurrencyEnum.Usd } = args ?? {}
      const context = createErrorContext('TokenBalance.tokenProjectMarket', {
        tokenBalanceId: parent.id,
        tokenId: parent.token?.id,
        tokenProjectId: parent.tokenProjectMarket?.tokenProject?.id,
        currency,
      })

      try {
        // TokenBalance parent: need token identity to build TokenProjectMarket
        if (!parent.token?.chain || !parent.token?.address || !parent.token?.id) {
          return undefined
        }

        const chain = AddressValidator.validateChain(parent.token.chain, 'chain')

        // Prefer token.address if available (more reliable)
        // According to type definition, token.address is optional (string | null | undefined)
        let address: string | undefined
        if (parent.token.address) {
          address = await AddressValidator.validateForChain(parent.token.address, chain, 'address')
        } else if (parent.token.id) {
          // Extract address from id format (e.g., "ethereum:0x...")
          address = parent.token.id.split(':')[1]
        }

        if (!address) {
          getLogger().debug('TokenBalance.tokenProjectMarket: Invalid address format', context)
          return undefined
        }

        // Get token project data
        const projectData = await getTokenProjectData(chain, address, {
          name: parent.token.name ?? undefined,
          symbol: parent.token.symbol ?? undefined,
        })
        if (!projectData) {
          getLogger().debug('TokenBalance.tokenProjectMarket: No project data found', context)
          return undefined
        }

        // Get token market data (price and TVL)
        const marketData = await getTokenMarketData(chain, address, currency as Currency)

        // Get additional market data using service functions
        const [marketCap, fullyDilutedValuation, pricePercentChange, priceHighLow52W] =
          await Promise.all([
            getTokenMarketCap(chain, address, currency as Currency).catch(() => null),
            getTokenFullyDilutedValuation(chain, address, currency as Currency).catch(() => null),
            getTokenPricePercentChange(chain, address, HistoryDurationEnum.Day).catch(() => null),
            getTokenPriceHighLow(
              chain,
              address,
              HistoryDurationEnum.Year,
              currency as Currency,
            ).catch(() => null),
          ])

        // Construct TokenProjectMarket using types from dataSource.types.ts
        // Note: GraphQL schema uses priceHigh52w/priceLow52w (lowercase w), but TypeScript type uses priceHigh52W/priceLow52W (uppercase W)
        // Using schema field names (lowercase w) to match GraphQL schema
        const tokenProjectMarket = {
          id: `${parent.token.id}:projectMarket:${currency as Currency}`,
          tokenProject: {
            id: projectData.id,
            logoUrl: projectData.logo?.url || undefined,
            isSpam: projectData.isSpam || undefined,
            __typename: GraphQLTypename.TokenProject,
          } as Maybe<ResolversParentTypes['TokenProject']> | undefined,
          currency,
          price: createSafeAmount(
            marketData?.price as
              | {
                  value: number | string | null | undefined
                  currency: Currency | undefined
                  id: string | undefined
                }
              | null
              | undefined,
            `${parent.token.id}:price:${currency as Currency}`,
            currency,
          ),
          marketCap: createSafeAmount(
            marketCap as
              | {
                  value: number | string | null | undefined
                  currency: Currency | undefined
                  id: string | undefined
                }
              | null
              | undefined,
            `${parent.token.id}:marketCap:${currency}`,
            currency,
          ),
          fullyDilutedValuation: createSafeAmount(
            fullyDilutedValuation as
              | {
                  value: number | string | null | undefined
                  currency: Currency | undefined
                  id: string | undefined
                }
              | null
              | undefined,
            `${parent.token.id}:fdv:${currency}`,
            currency,
          ),
          pricePercentChange24h: createSafeAmount(
            pricePercentChange as
              | {
                  value: number | string | null | undefined
                  currency: Currency | undefined
                  id: string | undefined
                }
              | null
              | undefined,
            `${parent.token.id}:pricePercentChange24h:${currency}`,
            currency,
            true, // Allow negative values for percentage changes
          ),
          relativeChange24: createSafeAmount(
            pricePercentChange as
              | {
                  value: number | string | null | undefined
                  currency: Currency | undefined
                  id: string | undefined
                }
              | null
              | undefined,
            `${parent.token.id}:relativeChange24:${currency}`,
            currency,
            true, // Allow negative values for percentage changes
          ),
          // Note: Schema uses priceHigh52w (lowercase w), but TypeScript type uses priceHigh52W (uppercase W)
          // Using schema field name (lowercase w) to match GraphQL schema
          priceHigh52w: createSafeAmount(
            priceHighLow52W?.high as
              | {
                  value: number | string | null | undefined
                  currency: Currency | undefined
                  id: string | undefined
                }
              | null
              | undefined,
            `${parent.token.id}:priceHigh52w:${currency}`,
            currency,
          ),
          priceLow52w: createSafeAmount(
            priceHighLow52W?.low as
              | {
                  value: number | string | null | undefined
                  currency: Currency | undefined
                  id: string | undefined
                }
              | null
              | undefined,
            `${parent.token.id}:priceLow52w:${currency}`,
            currency,
          ),
          __typename: GraphQLTypename.TokenProjectMarket,
        } as ResolversParentTypes['TokenProjectMarket'] | undefined
        return tokenProjectMarket
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('TokenBalance.tokenProjectMarket', error, context)
          return undefined
        }
        logErrorWithContext('TokenBalance.tokenProjectMarket', error, context)
        return undefined
      }
    },
  },

  TokenProjectMarket: {
    /**
     * Resolve TokenProjectMarket.id field
     * Format: "tokenProjectMarket:{tokenId}:{currency}" or use existing id
     */
    id: (
      parent: ResolversParentTypes['TokenProjectMarket'],
      _args: unknown,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ) => {
      // If id already exists, return it
      if (parent.id !== null && parent.id !== undefined) {
        return parent.id
      }
      // Generate from tokenProject and currency
      const tokenProjectId = parent.tokenProject?.id || 'unknown'
      const currency = parent.currency || 'USD'
      return `tokenProjectMarket:${tokenProjectId}:${currency}`
    },

    /**
     * Resolve TokenProjectMarket.priceHighLow field
     * Returns Amount based on highLow parameter (HIGH or LOW)
     */
    priceHighLow: async (
      parent: TokenProjectMarketParent,
      args: TokenProjectMarketPriceHighLowArgs,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<Maybe<ResolversParentTypes['Amount']> | undefined> => {
      const { duration, highLow } = args
      const context = createErrorContext('TokenProjectMarket.priceHighLow', {
        projectMarketId: parent.id,
        currency: parent.currency,
        duration,
        highLow,
      })

      try {
        const chainAndAddress = await extractChainAndAddressFromProject(
          parent.tokenProject,
          context,
          'TokenProjectMarket.priceHighLow',
        )
        if (!chainAndAddress) {
          return undefined
        }

        const { chain: validatedChain, address } = chainAndAddress
        const currency = parent.currency || CurrencyEnum.Usd

        // Fetch price high/low from service
        const priceHighLow = await getTokenPriceHighLow(
          validatedChain,
          address,
          duration as HistoryDuration,
          currency as Currency,
        )
        if (!priceHighLow) {
          getLogger().debug(
            'TokenProjectMarket.priceHighLow: No price high/low data available',
            context,
          )
          return undefined
        }

        // Select the requested value based on highLow parameter
        let selectedAmount:
          | {
              value: number | string | null | undefined
              currency: Currency | undefined
              id: string | undefined
            }
          | null
          | undefined = null
        if (highLow === 'HIGH') {
          selectedAmount = priceHighLow.high
            ? {
                value: priceHighLow.high.value,
                currency: priceHighLow.high.currency as Currency | undefined,
                id: priceHighLow.high.id,
              }
            : null
        } else if (highLow === 'LOW') {
          selectedAmount = priceHighLow.low
            ? {
                value: priceHighLow.low.value,
                currency: priceHighLow.low.currency as Currency | undefined,
                id: priceHighLow.low.id,
              }
            : null
        } else {
          // Default to high if highLow is not specified
          selectedAmount = priceHighLow.high
            ? {
                value: priceHighLow.high.value,
                currency: priceHighLow.high.currency as Currency,
                id: priceHighLow.high.id,
              }
            : priceHighLow.low
            ? {
                value: priceHighLow.low.value,
                currency: priceHighLow.low.currency as Currency,
                id: priceHighLow.low.id,
              }
            : null
        }

        if (!selectedAmount) {
          getLogger().debug(
            'TokenProjectMarket.priceHighLow: No data for requested highLow value',
            context,
          )
          return undefined
        }

        // Return Amount object matching GraphQL schema
        const value =
          typeof selectedAmount.value === 'number'
            ? selectedAmount.value
            : parseFloat(String(selectedAmount.value || 0))

        if (isNaN(value) || !isFinite(value)) {
          getLogger().debug('TokenProjectMarket.priceHighLow: Invalid value', context)
          return undefined
        }

        return {
          id:
            selectedAmount.id || `${validatedChain}:${address}:priceHighLow:${highLow}:${duration}`,
          value,
          currency: selectedAmount.currency || currency,
          __typename: GraphQLTypename.Amount,
        } as Maybe<ResolversParentTypes['Amount']> | undefined
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('TokenProjectMarket.priceHighLow: Validation error', error, context)
          return undefined
        }
        logErrorWithContext('TokenProjectMarket.priceHighLow: Error', error, context)
        return undefined
      }
    },

    /**
     * Resolve TokenProjectMarket.priceHistory field
     * Returns price history for the token project market
     */
    priceHistory: async (
      parent: TokenProjectMarketParent,
      args: TokenProjectMarketPriceHistoryArgs,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<Maybe<Array<Maybe<ResolversParentTypes['TimestampedAmount']>> | undefined>> => {
      const { duration, maxLength } = args
      const context = createErrorContext('TokenProjectMarket.priceHistory', {
        projectMarketId: parent.id,
        currency: parent.currency,
        duration,
        maxLength,
      })

      try {
        if (!parent.tokenProject) {
          return undefined
        }
        // Prefer token.chain/address when present (e.g. from TokenProject.markets); otherwise resolve from tokenProject
        let chainAndAddress: { chain: Chain; address: string } | null = null
        if (parent.token?.chain && parent.token?.address) {
          chainAndAddress = { chain: parent.token.chain, address: parent.token.address }
        } else {
          chainAndAddress = await extractChainAndAddressFromProject(
            parent.tokenProject,
            context,
            'TokenProjectMarket.priceHistory',
          )
        }
        if (!chainAndAddress) {
          return undefined
        }

        const { chain: validatedChain, address } = chainAndAddress
        const currency = parent.currency

        // Fetch price history from service
        const priceHistoryData = await getTokenPriceHistory(
          validatedChain,
          address,
          duration as HistoryDuration,
          currency,
        )
        if (!priceHistoryData || priceHistoryData.length === 0) {
          getLogger().debug(
            'TokenProjectMarket.priceHistory: No price history data available',
            context,
          )
          return undefined
        }

        // Apply maxLength if specified
        let result = priceHistoryData
        if (maxLength && maxLength > 0 && result.length > maxLength) {
          result = result.slice(0, maxLength)
        }

        // Transform to TimestampedAmount format
        return result
          .map((item) => {
            const value =
              typeof item.value === 'number' ? item.value : parseFloat(String(item.value || 0))
            if (isNaN(value) || !isFinite(value)) {
              return null
            }
            return {
              id: item.id || `${item.timestamp}_${currency}`,
              timestamp: item.timestamp,
              value,
              currency: (item.currency as Currency) || currency,
              __typename: GraphQLTypename.TimestampedAmount,
            } as ResolversParentTypes['TimestampedAmount']
          })
          .filter((item): item is ResolversParentTypes['TimestampedAmount'] => item !== null)
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext('TokenProjectMarket.priceHistory: Validation error', error, context)
          return undefined
        }
        logErrorWithContext('TokenProjectMarket.priceHistory: Error', error, context)
        return undefined
      }
    },

    /**
     * Resolve TokenProjectMarket.pricePercentChange field
     * Returns price percent change for the token project market
     */
    pricePercentChange: async (
      parent: TokenProjectMarketParent,
      args: TokenProjectMarketPricePercentChangeArgs,
      _graphQLContext: GraphQLContext,
      _info?: GraphQLResolveInfo,
    ): Promise<ResolversParentTypes['Amount'] | null> => {
      const { duration } = args
      const context = createErrorContext('TokenProjectMarket.pricePercentChange', {
        projectMarketId: parent.id,
        currency: parent.currency,
        duration,
      })

      try {
        const chainAndAddress = await extractChainAndAddressFromProject(
          parent.tokenProject,
          context,
          'TokenProjectMarket.pricePercentChange',
        )
        if (!chainAndAddress) {
          return null
        }

        const { chain: validatedChain, address } = chainAndAddress
        const currency = parent.currency

        // Fetch price percent change from service
        const pricePercentChange = await getTokenPricePercentChange(
          validatedChain,
          address,
          duration as HistoryDuration,
          currency,
        )
        if (!pricePercentChange) {
          getLogger().debug(
            'TokenProjectMarket.pricePercentChange: No price percent change data available',
            context,
          )
          return null
        }

        // Validate and return Amount
        const value =
          typeof pricePercentChange.value === 'number'
            ? pricePercentChange.value
            : parseFloat(String(pricePercentChange.value || 0))

        if (isNaN(value) || !isFinite(value)) {
          getLogger().debug('TokenProjectMarket.pricePercentChange: Invalid value', context)
          return null
        }

        return {
          id:
            pricePercentChange.id || `${validatedChain}:${address}:pricePercentChange:${duration}`,
          value,
          currency: (pricePercentChange.currency as Currency) || currency,
          __typename: GraphQLTypename.Amount,
        } as ResolversParentTypes['Amount']
      } catch (error) {
        if (error instanceof AddressValidator.ValidationError) {
          logErrorWithContext(
            'TokenProjectMarket.pricePercentChange: Validation error',
            error,
            context,
          )
          return null
        }
        logErrorWithContext('TokenProjectMarket.pricePercentChange: Error', error, context)
        return null
      }
    },
  },
}

export type {
  TokenBalanceParent,
  TokenBalanceTokenResolverParent,
} from './portfolioResolverParentTypes.js'
