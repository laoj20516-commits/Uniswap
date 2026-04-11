/**
 * Multi-Chain Query Utilities
 *
 * Provides utilities for querying multiple chains concurrently with proper
 * error handling, rate limiting, and result aggregation.
 *
 * ✅ Supports stablecoin symbol normalization (USDC, USDT, DAI, BUSD, USDB, cUSD)
 * ✅ Supports native token placeholder normalization (NATIVE)
 *
 * @module multiChainQuery
 */

import type { Chain } from '../../types/chain.js'
import type { TokenKeyType } from '../../constants/tokenKeys.js'
import { getLogger } from '../../utils/logger.js'
import { currencyFromChainAndAddress, isNativeCurrency } from './currencyResolver.js'
import { AddressValidator } from '../utils/validation.js'
// ✅ 导入 chainInfo 类型和函数，确保使用统一的链信息接口
import { getBackendChainInfo } from '../../types/chainInfo.types.js'
/**
 * Options for multi-chain queries
 */
export interface MultiChainQueryOptions {
  /** Maximum number of concurrent queries (default: 5) */
  maxConcurrency?: number
  /** Whether to continue on errors (default: true) */
  continueOnError?: boolean
  /** Operation name for logging */
  operation?: string
}

/**
 * Result of a single chain query
 */
export interface ChainQueryResult<T> {
  chain: Chain
  result: T
  error?: Error
}

/**
 * Queries multiple chains concurrently with controlled concurrency
 *
 * Executes a query function for each chain with controlled concurrency.
 * Results are returned in the same order as input chains, with error handling.
 *
 * @param chains - Array of chains to query
 * @param queryFn - Function to execute for each chain
 * @param options - Query options
 * @returns Array of results, one per chain
 *
 * @example
 * ```typescript
 * const results = await queryMultipleChainsConcurrently(
 *   [ChainEnum.Ethereum, ChainEnum.Polygon],
 *   async (chain) => {
 *     return await fetchDataForChain(chain)
 *   },
 *   { maxConcurrency: 3, operation: 'fetchTokens' }
 * )
 * ```
 */
export async function queryMultipleChainsConcurrently<T>(
  chains: Chain[],
  queryFn: (chain: Chain) => Promise<T>,
  options: MultiChainQueryOptions = {}
): Promise<Array<ChainQueryResult<T>>> {
  const {
    maxConcurrency = 5,
    continueOnError = true,
    operation = 'multiChainQuery',
  } = options

  if (chains.length === 0) {
    return []
  }

  const results: Array<ChainQueryResult<T>> = []
  const executing: Promise<void>[] = []

  // Process chains with controlled concurrency
  for (let i = 0; i < chains.length; i++) {
    const chain = chains[i]

    // Create promise for this chain query
    const promise = (async () => {
      try {
        const result = await queryFn(chain)
        results[i] = { chain, result }
      } catch (error) {
        const err = error instanceof Error ? error : new Error(String(error))
        getLogger().error(`${operation}: Error querying chain ${chain}`, {
          operation,
          chain,
          error: err.message,
          stack: err.stack,
        })

        if (continueOnError) {
          results[i] = { chain, result: null as T, error: err }
        } else {
          throw err
        }
      }
    })()

    executing.push(promise)

    // Wait for a slot if we've reached max concurrency
    if (executing.length >= maxConcurrency) {
      await Promise.race(executing)
      executing.splice(
        executing.findIndex((p) => p === promise),
        1
      )
    }
  }

  // Wait for all remaining queries
  await Promise.all(executing)

  return results
}

/**
 * Aggregates results from multiple chain queries
 *
 * Combines results from multiple chains into a single array, filtering out errors
 * if continueOnError was true.
 *
 * @param chainResults - Array of chain query results
 * @param filterErrors - Whether to filter out results with errors (default: true)
 * @returns Aggregated array of results
 *
 * @example
 * ```typescript
 * const allResults = aggregateChainResults(results, true)
 * ```
 */
export function aggregateChainResults<T>(
  chainResults: Array<ChainQueryResult<T>>,
  filterErrors: boolean = true
): T[] {
  return chainResults
    .filter((result) => !filterErrors || !result.error)
    .map((result) => result.result)
}

/**
 * Groups chain results by success/error status
 *
 * Separates successful results from errors for easier handling.
 *
 * @param chainResults - Array of chain query results
 * @returns Object with successful results and errors
 *
 * @example
 * ```typescript
 * const { successful, errors } = groupChainResults(results)
 * ```
 */
export function groupChainResults<T>(chainResults: Array<ChainQueryResult<T>>): {
  successful: Array<ChainQueryResult<T>>
  errors: Array<ChainQueryResult<T>>
} {
  const successful: Array<ChainQueryResult<T>> = []
  const errors: Array<ChainQueryResult<T>> = []

  for (const result of chainResults) {
    if (result.error) {
      errors.push(result)
    } else {
      successful.push(result)
    }
  }

  return { successful, errors }
}

/**
 * Normalizes token address for multi-chain queries
 *
 * Handles stablecoin symbols (USDC, USDT, DAI, BUSD, USDB, cUSD) and native token placeholders (NATIVE)
 * to ensure consistent address format across chains.
 *
 * @param chain - Chain to normalize address for
 * @param address - Token address, stablecoin symbol, or native token placeholder
 * @returns Normalized address or undefined if normalization fails
 *
 * @example
 * ```typescript
 * // Normalize stablecoin symbol
 * const usdcAddress = normalizeAddressForChain(Chain.Ethereum, 'USDC')
 * // Returns: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
 *
 * // Normalize native token placeholder
 * const nativeAddress = normalizeAddressForChain(Chain.Polygon, 'NATIVE')
 * // Returns: '0x0000000000000000000000000000000000001010'
 *
 * // Normalize regular address
 * const normalized = normalizeAddressForChain(Chain.Ethereum, '0xABC...')
 * // Returns: normalized address
 * ```
 */
export function normalizeAddressForChain(
  chain: Chain,
  address: string
): string | undefined {
  if (!address) {
    return undefined
  }

  try {
    // ✅ Use normalizeTokenAddress to handle stablecoin symbols and native placeholders
    const normalized = AddressValidator.normalizeToken(chain, address)

    if (!normalized) {
      getLogger().debug(`multiChainQuery: Cannot normalize address ${address} for chain ${chain}`)
      return undefined
    }

    // ✅ For Solana chains, addresses are Base58 format and case-sensitive
    // For EVM chains, addresses are hex format and should be lowercase
    // normalizeTokenAddress already handles this, but we ensure consistency here
    if (AddressValidator.isSolana(chain)) {
      // Solana addresses are Base58 and case-sensitive, return as-is
      return normalized
    } else {
      // EVM addresses should be lowercase for consistency
      return normalized.toLowerCase()
    }
  } catch (error) {
    getLogger().error(`multiChainQuery: Error normalizing address ${address} for chain ${chain}`, {
      chain,
      address,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}

/**
 * Normalizes addresses for multiple chains
 *
 * Batch version of normalizeAddressForChain for processing multiple chain-address pairs.
 *
 * @param chainAddressPairs - Array of { chain, address } pairs to normalize
 * @returns Map of normalized addresses keyed by chain
 *
 * @example
 * ```typescript
 * const normalized = normalizeAddressesForChains([
 *   { chain: Chain.Ethereum, address: 'USDC' },
 *   { chain: Chain.Bnb, address: 'BUSD' },
 *   { chain: Chain.Polygon, address: 'NATIVE' },
 * ])
 * // Returns: Map with normalized addresses for each chain
 * ```
 */
export function normalizeAddressesForChains(
  chainAddressPairs: Array<{ chain: Chain; address: string }>
): Map<Chain, string> {
  const normalized = new Map<Chain, string>()

  for (const { chain, address } of chainAddressPairs) {
    const normalizedAddress = normalizeAddressForChain(chain, address)
    if (normalizedAddress) {
      normalized.set(chain, normalizedAddress)
    }
  }

  return normalized
}

/**
 * Validates and normalizes addresses for multi-chain queries
 *
 * Combines validation and normalization for safer multi-chain operations.
 * Validates the chain first, then normalizes the address.
 *
 * ✅ 使用 getBackendChainInfo 来验证链信息
 * Uses getBackendChainInfo to validate chain information
 *
 * @param chain - Chain to validate and normalize address for
 * @param address - Token address, stablecoin symbol, or native token placeholder
 * @returns Object with validated chain and normalized address, or undefined if validation fails
 *
 * @example
 * ```typescript
 * const result = validateAndNormalizeAddressForChain('ethereum', 'USDC')
 * // Returns: { chain: Chain.Ethereum, address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48' }
 * ```
 */
export function validateAndNormalizeAddressForChain(
  chain: string | Chain,
  address: string
): { chain: Chain; address: string } | undefined {
  try {
    // ✅ Validate chain first
    const validatedChain = AddressValidator.validateChain(chain, 'chain')

    // ✅ 使用 getBackendChainInfo 来验证链信息（可选，用于日志和调试）
    const chainInfo = getBackendChainInfo(validatedChain)
    if (chainInfo && process.env.VERBOSE_LOGS === 'true') {
      getLogger().debug(`multiChainQuery: Chain info validated`, {
        chain: validatedChain,
        chainId: chainInfo.chainId,
        name: chainInfo.name,
      })
    }

    // ✅ Normalize address
    const normalizedAddress = normalizeAddressForChain(validatedChain, address)

    if (!normalizedAddress) {
      getLogger().debug(`multiChainQuery: Cannot normalize address ${address} for chain ${validatedChain}`)
      return undefined
    }

    // ✅ Validate normalized address format
    if (!AddressValidator.isValid(normalizedAddress, validatedChain)) {
      getLogger().debug(`multiChainQuery: Invalid address format after normalization`, {
        chain: validatedChain,
        address,
        normalizedAddress,
      })
      return undefined
    }

    return { chain: validatedChain, address: normalizedAddress }
  } catch (error) {
    getLogger().error(`multiChainQuery: Error validating and normalizing address`, {
      chain,
      address,
      error: error instanceof Error ? error.message : String(error),
    })
    return undefined
  }
}

/**
 * Checks if an address is a stablecoin for a given chain
 *
 * @param chain - Chain to check
 * @param address - Address to check
 * @returns true if the address is a known stablecoin on this chain
 *
 * @example
 * ```typescript
 * const isUSDC = isStablecoinForChain(Chain.Ethereum, '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
 * // Returns: true
 * ```
 */
export function isStablecoinForChain(chain: Chain, address: string): boolean {
  return AddressValidator.isStablecoin(address, chain)
}

/**
 * Checks if an address is a native token for a given chain
 *
 * @param chain - Chain to check
 * @param address - Address to check
 * @returns true if the address represents a native token on this chain
 *
 * @example
 * ```typescript
 * const isNative = isNativeTokenForChain(Chain.Ethereum, DEFAULT_NATIVE_ADDRESS)
 * // Returns: true
 * ```
 */
export function isNativeTokenForChain(chain: Chain, address: string): boolean {
  const currency = currencyFromChainAndAddress(chain, address)
  return currency !== null && isNativeCurrency(currency)
}

/**
 * Gets stablecoin address for multiple chains
 *
 * Batch version for getting the same stablecoin across multiple chains.
 *
 * @param chains - Array of chains to get stablecoin address for
 * @param symbol - Stablecoin symbol (USDC, USDT, DAI, BUSD, USDB, cUSD)
 * @returns Map of stablecoin addresses keyed by chain
 *
 * @example
 * ```typescript
 * const usdcAddresses = getStablecoinAddressesForChains(
 *   [Chain.Ethereum, Chain.Polygon, Chain.Arbitrum],
 *   TokenKey.USDC
 * )
 * // Returns: Map with USDC addresses for each chain
 * ```
 */
export function getStablecoinAddressesForChains(
  chains: Chain[],
  symbol: TokenKeyType
): Map<Chain, string> {
  const addresses = new Map<Chain, string>()

  for (const chain of chains) {
    const address = AddressValidator.getStablecoin(chain, symbol)
    if (address) {
      addresses.set(chain, address)
    }
  }

  return addresses
}

/**
 * Filters chains that support a specific stablecoin
 *
 * @param chains - Array of chains to check
 * @param symbol - Stablecoin symbol (use TokenKey constants, e.g. TokenKey.USDC, TokenKey.BUSD_BSC)
 * @returns Array of chains that support this stablecoin
 *
 * @example
 * ```typescript
 * const chainsWithBUSD = filterChainsWithStablecoin(
 *   [Chain.Ethereum, Chain.Bnb, Chain.Polygon],
 *   TokenKey.BUSD_BSC
 * )
 * // Returns: [Chain.Bnb] (only BNB chain has BUSD)
 * ```
 */
export function filterChainsWithStablecoin(
  chains: Chain[],
  symbol: TokenKeyType
): Chain[] {
  return chains.filter((chain) => {
    const address = AddressValidator.getStablecoin(chain, symbol)
    return !!address
  })
}

/**
 * Validates multiple chains before multi-chain query
 *
 * Filters out invalid chains and logs warnings for invalid ones.
 *
 * @param chains - Array of chains to validate
 * @returns Object with validated chains and invalid chains
 *
 * @example
 * ```typescript
 * const { valid, invalid } = validateChains(['ethereum', 'invalid', 'polygon'])
 * // Returns: { valid: [Chain.Ethereum, Chain.Polygon], invalid: ['invalid'] }
 * ```
 */
export function validateChains(chains: (string | Chain)[]): {
  valid: Chain[]
  invalid: string[]
} {
  const valid: Chain[] = []
  const invalid: string[] = []

  for (const chain of chains) {
    try {
      const validatedChain = AddressValidator.validateChain(chain, 'chain')
      valid.push(validatedChain)
    } catch (error) {
      invalid.push(String(chain))
      getLogger().debug(`multiChainQuery: Invalid chain ${chain}`, {
        chain,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return { valid, invalid }
}

/**
 * Checks if a chain is Solana
 *
 * @param chain - Chain to check
 * @returns true if the chain is Solana
 *
 * @example
 * ```typescript
 * const isSolana = isSolanaChainForMultiQuery(Chain.Solana)
 * // Returns: true
 * ```
 */
export function isSolanaChainForMultiQuery(chain: Chain): boolean {
  return AddressValidator.isSolana(chain)
}

/**
 * Separates chains into Solana and EVM chains
 *
 * Useful for handling different address formats and query strategies.
 *
 * @param chains - Array of chains to separate
 * @returns Object with Solana chains and EVM chains
 *
 * @example
 * ```typescript
 * const { solana, evm } = separateChainsByType([
 *   Chain.Ethereum,
 *   Chain.Solana,
 *   Chain.Polygon
 * ])
 * // Returns: { solana: [Chain.Solana], evm: [Chain.Ethereum, Chain.Polygon] }
 * ```
 */
export function separateChainsByType(chains: Chain[]): {
  solana: Chain[]
  evm: Chain[]
} {
  const solana: Chain[] = []
  const evm: Chain[] = []

  for (const chain of chains) {
    if (AddressValidator.isSolana(chain)) {
      solana.push(chain)
    } else {
      evm.push(chain)
    }
  }

  return { solana, evm }
}

/**
 * Filters out Solana chains from a chain array
 *
 * Useful when you only want to query EVM chains.
 *
 * @param chains - Array of chains to filter
 * @returns Array of EVM chains only
 *
 * @example
 * ```typescript
 * const evmChains = filterEVMChains([Chain.Ethereum, Chain.Solana, Chain.Polygon])
 * // Returns: [Chain.Ethereum, Chain.Polygon]
 * ```
 */
export function filterEVMChains(chains: Chain[]): Chain[] {
  return chains.filter((chain) => !AddressValidator.isSolana(chain))
}

/**
 * Filters Solana chains from a chain array
 *
 * Useful when you only want to query Solana chains.
 *
 * @param chains - Array of chains to filter
 * @returns Array of Solana chains only
 *
 * @example
 * ```typescript
 * const solanaChains = filterSolanaChains([Chain.Ethereum, Chain.Solana, Chain.Polygon])
 * // Returns: [Chain.Solana]
 * ```
 */
export function filterSolanaChains(chains: Chain[]): Chain[] {
  return chains.filter((chain) => AddressValidator.isSolana(chain))
}

/**
 * Normalizes addresses for multiple chains with Solana-aware handling
 *
 * Handles Solana and EVM chains differently based on their address formats.
 *
 * @param chainAddressPairs - Array of { chain, address } pairs to normalize
 * @returns Object with normalized addresses separated by chain type
 *
 * @example
 * ```typescript
 * const normalized = normalizeAddressesForChainsWithType([
 *   { chain: Chain.Ethereum, address: 'USDC' },
 *   { chain: Chain.Solana, address: 'NATIVE' },
 *   { chain: Chain.Polygon, address: '0x123...' },
 * ])
 * // Returns: {
 * //   solana: Map([[Chain.Solana, 'So11111111111111111111111111111111111111112']]),
 * //   evm: Map([[Chain.Ethereum, '0xa0b8...'], [Chain.Polygon, '0x123...']])
 * // }
 * ```
 */
export function normalizeAddressesForChainsWithType(
  chainAddressPairs: Array<{ chain: Chain; address: string }>
): {
  solana: Map<Chain, string>
  evm: Map<Chain, string>
} {
  const solana = new Map<Chain, string>()
  const evm = new Map<Chain, string>()

  for (const { chain, address } of chainAddressPairs) {
    const normalizedAddress = normalizeAddressForChain(chain, address)
    if (normalizedAddress) {
      if (AddressValidator.isSolana(chain)) {
        solana.set(chain, normalizedAddress)
      } else {
        evm.set(chain, normalizedAddress)
      }
    }
  }

  return { solana, evm }
}

