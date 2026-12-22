/**
 * Solana Data Service
 *
 * Handles chainId 101 (Solana) and wrapped native WSOL (base58 So11111111111111111111111111111111111111112).
 * sdk-core WETH9 is EVM-only; Solana wrapped native lives here and in chainAddresses (WRAPPED_NATIVE_CURRENCY).
 *
 * Provides data fetching for Solana chain through local data sources and Jupiter API.
 * Priority: localTokens.json > Jupiter API
 * Solana doesn't use Uniswap subgraph, so we fetch data from local sources or external APIs.
 */

import { getLogger } from '../../utils/logger.js'
import axios from 'axios'
import { Connection, PublicKey } from '@solana/web3.js'
import { getRpcUrl } from '../../utils/rpc.js'
import { Chain as ChainType } from '../../types/chain.js'
import { getLocalToken } from './localDataService.js'
import { CacheKeys } from '../utils/CacheKeyBuilder.js'
import { getTTLByKeySync, TTL_PRESETS, msToSeconds } from '../utils/CacheTTL.js'
import { TokenInfo } from '@laotl5342/token-lists'
import { getCurrentISOString, getCurrentTimestamp } from '../../services/time-helpers/index.js'

// Jupiter API endpoints
// Standard Jupiter API (v7.0.4)
const JUPITER_PRICE_API = 'https://price.jup.ag/v4'
const JUPITER_QUOTE_API = 'https://quote-api.jup.ag/v6'
const JUPITER_TOKENS_API = 'https://token.jup.ag'
const JUPITER_SWAP_API = 'https://api.jup.ag/swap/v1' // Standard swap API
// Public JupiterAPI (different rate limits, includes pump.fun)
const JUPITER_PUBLIC_API = 'https://public.jupiterapi.com'

/**
 * Determine which Jupiter API to use
 * Returns 'public' for public API (includes pump.fun) or 'standard' for standard API
 * Can be controlled via JUPITER_USE_PUBLIC_API environment variable
 * If not set, defaults to 'standard'
 */
function getSolanaJupiterApiType(): 'public' | 'standard' {
  // Allow explicit control via environment variable
  if (process.env.JUPITER_USE_PUBLIC_API === 'true') {
    return 'public'
  }
  // Default to standard API
  return 'standard'
}

/**
 * Get the base URL for Jupiter API based on API type
 */
export function getSolanaJupiterBaseUrl(apiType: 'public' | 'standard' = getSolanaJupiterApiType()): string {
  return apiType === 'public' ? JUPITER_PUBLIC_API : JUPITER_SWAP_API
}

// Rate limiting configuration
// Jupiter API rate limits: Up to 10 requests/sec, 1 RPS for /swap-instructions
const RATE_LIMIT_CONFIG = {
  general: {
    maxRequests: 10,
    windowMs: 1000, // 1 second
  },
  swapInstructions: {
    maxRequests: 1,
    windowMs: 1000, // 1 second
  },
}

// Request tracking for rate limiting
export interface RequestWindow {
  count: number
  resetAt: number
}

const rateLimitWindows = new Map<string, RequestWindow>()

/**
 * Check and enforce rate limiting
 * Returns true if request is allowed, false if rate limited
 */
function checkSolanaRateLimit(endpoint: 'general' | 'swapInstructions'): boolean {
  const config = endpoint === 'swapInstructions'
    ? RATE_LIMIT_CONFIG.swapInstructions
    : RATE_LIMIT_CONFIG.general

  const now = getCurrentTimestamp()
  const windowKey = endpoint

  let window = rateLimitWindows.get(windowKey)

  // Reset window if expired
  if (!window || now >= window.resetAt) {
    window = {
      count: 0,
      resetAt: now + config.windowMs,
    }
    rateLimitWindows.set(windowKey, window)
  }

  // Check if limit exceeded
  if (window.count >= config.maxRequests) {
    getLogger().debug('SolanaService: Rate limit exceeded', {
      endpoint,
      count: window.count,
      maxRequests: config.maxRequests,
      resetAt: getCurrentISOString(),
    })
    return false
  }

  // Increment counter
  window.count++
  return true
}

// Cache configuration
const PRICE_CACHE_TTL = msToSeconds(
  getTTLByKeySync(
    CacheKeys.tokenPrice({ chain: ChainType.Solana, address: '0x123...' })
  )
) // 5 minutes

// Fix: `contract` property does not exist on the argument for CacheKeys.token
const TOKEN_INFO_CACHE_TTL = msToSeconds(
  getTTLByKeySync(
    CacheKeys.token({ chain: ChainType.Solana, address: '0x123...' })
  )
) // 5 minutes

export interface CacheEntry<T> {
  data: T
  timestamp: number
}

/**
 * ✅ Jupiter API 路由数据结构
 */
export interface JupiterRouteStep {
  swapInfo?: {
    ammKey?: string
    label?: string
    inputMint?: string
    outputMint?: string
    inAmount?: string
    outAmount?: string
    feeAmount?: string
    feeMint?: string
  }
  percent?: number
  [key: string]: unknown
}

export interface JupiterRoutePlan {
  swapInfo?: {
    ammKey?: string
    label?: string
    inputMint?: string
    outputMint?: string
    inAmount?: string
    outAmount?: string
    feeAmount?: string
    feeMint?: string
  }
  percent?: number
  [key: string]: unknown
}

/**
 * ✅ Jupiter Quote 响应数据结构
 */
export interface JupiterQuoteResponse {
  inputMint?: string
  inAmount?: string
  outputMint?: string
  outAmount?: string
  otherAmountThreshold?: string
  swapMode?: string
  slippageBps?: number
  platformFee?: {
    amount?: string
    feeBps?: number
  }
  priceImpactPct?: number
  routePlan?: JupiterRoutePlan[]
  contextSlot?: number
  timeTaken?: number
  [key: string]: unknown
}

/**
 * ✅ Solana Quote 数据结构
 */
export interface SolanaQuote {
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  priceImpactPct?: number
  route?: JupiterRoutePlan[]
}

// Caches
const priceCache = new Map<string, CacheEntry<number>>()
const tokenInfoCache = new Map<string, CacheEntry<{ address: string; symbol?: string; name?: string; decimals?: number; logoURI?: string }>>()
const quoteCache = new Map<string, CacheEntry<SolanaQuote>>()

/**
 * Validate Solana address format (Base58 encoding)
 * Solana addresses are 32-44 characters long using Base58 alphabet
 */
export function validateSolanaAddress(address: string): string {
  if (!address || typeof address !== 'string') {
    throw new Error('Address must be a non-empty string')
  }

  const trimmed = address.trim()

  // Solana address format: Base58 encoded, 32-44 characters
  // Base58 alphabet: 123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz (no 0, O, I, l)
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(trimmed)) {
    throw new Error(`Invalid Solana address format: ${address}`)
  }

  return trimmed
}

/** Solana mainnet-beta chain id (matches GraphQL / Trading API). */
const SOLANA_CHAIN_ID_NUM = 101

/**
 * Native SOL balance in lamports via Solana JSON-RPC (not ethers — Solana nodes do not serve eth_getBalance).
 * Returns null when the owner is not a valid Base58 pubkey, RPC URL is missing, or the RPC call fails.
 */
export async function getSolanaNativeBalanceLamports(ownerAddress: string): Promise<number | null> {
  let trimmed: string
  try {
    trimmed = validateSolanaAddress(ownerAddress)
  } catch {
    return null
  }

  const rpcUrl = getRpcUrl(SOLANA_CHAIN_ID_NUM)
  if (!rpcUrl) {
    return null
  }

  try {
    const connection = new Connection(rpcUrl, 'confirmed')
    const pubkey = new PublicKey(trimmed)
    return await connection.getBalance(pubkey)
  } catch (error) {
    getLogger().debug('SolanaService: native balance RPC failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Get token price from local data source first, then Jupiter API
 * Priority: localTokens.json > Jupiter API
 * @param tokenMint - Solana token mint address
 */
export async function getSolanaTokenPrice(tokenMint: string): Promise<number | null> {
  try {
    const validatedAddress = validateSolanaAddress(tokenMint)
    const cacheKey = `price_${validatedAddress}`

    // Check cache first
    const cached = priceCache.get(cacheKey)
    if (cached && getCurrentTimestamp() - cached.timestamp < PRICE_CACHE_TTL) {
      getLogger().debug('SolanaService: Price cache HIT', { tokenMint: validatedAddress })
      return cached.data
    }

    // 1. Priority: Try local data source first
    try {
      const localToken = getLocalToken(ChainType.Solana, tokenMint)
      if (localToken) {
        // Extract price from various possible field paths
        // TokenMarket has price?: Amount (not priceUSD)
        // LocalTokenDataSource has price?: number (not priceUSD)
        const priceValue = localToken.market?.price?.value ||
                          localToken.price

        if (priceValue !== undefined && priceValue !== null) {
          const price = typeof priceValue === 'string' ? parseFloat(priceValue) : priceValue
          // Validate that the parsed value is a valid number (not NaN or Infinity)
          // This prevents GraphQL Float type errors
          if (!isNaN(price) && isFinite(price) && price > 0) {
            // Cache the result
            priceCache.set(cacheKey, { data: price, timestamp: getCurrentTimestamp() })
            getLogger().debug('SolanaService: Fetched price from local data source', {
              tokenMint: validatedAddress,
              price,
            })
            return price
          }
        }
      }
    } catch (localError) {
      getLogger().debug('SolanaService: Local data source lookup failed', {
        tokenMint: validatedAddress,
        error: localError instanceof Error ? localError.message : String(localError),
      })
    }

    // 2. Fallback to Jupiter API only if explicitly enabled
    // 默认禁用 Jupiter API，优先使用本地数据源
    // 如果需要启用，可以设置 ENABLE_JUPITER_API=true
    if (process.env.ENABLE_JUPITER_API === 'true') {
      // Check rate limit before making request
      if (!checkSolanaRateLimit('general')) {
        getLogger().debug('SolanaService: Rate limit exceeded for price API', {
          tokenMint: validatedAddress,
        })
        return null
      }

      try {
        const response = await axios.get(`${JUPITER_PRICE_API}/price`, {
          params: {
            ids: validatedAddress,
          },
          timeout: 80, // 80ms latency requirement
        })

        const priceData = response.data?.data?.[validatedAddress]
        if (priceData && priceData.price) {
          const price = parseFloat(priceData.price)
          // Validate that the parsed value is a valid number (not NaN or Infinity)
          // This prevents GraphQL Float type errors
          if (!isNaN(price) && isFinite(price) && price > 0) {
            // Cache the result
            priceCache.set(cacheKey, { data: price, timestamp: getCurrentTimestamp() })
            getLogger().debug('SolanaService: Fetched price from Jupiter API', {
              tokenMint: validatedAddress,
              price,
            })
            return price
          }
        }
      } catch (jupiterError) {
        getLogger().debug('SolanaService: Jupiter API failed', {
          tokenMint: validatedAddress,
          error: jupiterError instanceof Error ? jupiterError.message : String(jupiterError),
        })
      }
    } else {
      getLogger().debug('SolanaService: Jupiter API disabled (use ENABLE_JUPITER_API=true to enable)', {
        tokenMint: validatedAddress,
      })
    }

    getLogger().debug('SolanaService: No price data available', { tokenMint: validatedAddress })
    return null
  } catch (error) {
    getLogger().debug('SolanaService: Failed to fetch token price', {
      tokenMint,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Get token info from local data source first, then Jupiter Token List
 * Priority: localTokens.json > Jupiter API
 * @param tokenMint - Solana token mint address
 */
export async function getSolanaTokenInfo(tokenMint: string): Promise<{
  address: string
  symbol?: string
  name?: string
  decimals?: number
  logoURI?: string
} | null> {
  try {
    const validatedAddress = validateSolanaAddress(tokenMint)
    const cacheKey = `tokenInfo_${validatedAddress}`

    // Check cache first
    const cached = tokenInfoCache.get(cacheKey)
    if (cached && getCurrentTimestamp() - cached.timestamp < TOKEN_INFO_CACHE_TTL) {
      getLogger().debug('SolanaService: Token info cache HIT', { tokenMint: validatedAddress })
      return cached.data
    }

    // 1. Priority: Try local data source first
    try {
      const localToken = getLocalToken(ChainType.Solana, tokenMint)
      if (localToken) {
        const tokenInfo = {
          address: validatedAddress,
          // Convert null to undefined to match return type (symbol?: string | undefined)
          symbol: localToken.symbol ?? undefined,
          name: localToken.name ?? undefined,
          decimals: localToken.decimals ?? 9, // Default to 9 decimals for Solana tokens
          logoURI: localToken.logoURI ?? localToken.project?.logoURI ?? undefined,
        }

        // Cache the result
        tokenInfoCache.set(cacheKey, { data: tokenInfo, timestamp: getCurrentTimestamp() })
        getLogger().debug('SolanaService: Fetched token info from local data source', {
          tokenMint: validatedAddress,
          hasSymbol: !!tokenInfo.symbol,
          hasName: !!tokenInfo.name,
          hasLogo: !!tokenInfo.logoURI,
        })
        return tokenInfo
      }
    } catch (localError) {
      getLogger().debug('SolanaService: Local data source lookup failed', {
        tokenMint: validatedAddress,
        error: localError instanceof Error ? localError.message : String(localError),
      })
    }

    // 2. Fallback to Jupiter API only if explicitly enabled
    // 默认禁用 Jupiter API，优先使用本地数据源
    // 如果需要启用，可以设置 ENABLE_JUPITER_API=true
    if (process.env.ENABLE_JUPITER_API === 'true') {
      // Check rate limit before making request
      if (!checkSolanaRateLimit('general')) {
        getLogger().debug('SolanaService: Rate limit exceeded for token info API', {
          tokenMint: validatedAddress,
        })
        return undefined as unknown as {
          address: string
          symbol?: string
          name?: string
          decimals?: number
          logoURI?: string
        }
      }

      try {
        const response = await axios.get(`${JUPITER_TOKENS_API}/all`, {
          timeout: 80, // 80ms latency requirement
        })

        const tokenList = response.data as Array<TokenInfo>

        const token = tokenList?.find((t) => t.address === validatedAddress)
        if (token) {
          const tokenInfo = {
            address: token.address,
            symbol: token.symbol,
            name: token.name,
            decimals: token.decimals || 9,
            logoURI: token.logoURI,
          }

          // Cache the result
          tokenInfoCache.set(cacheKey, { data: tokenInfo, timestamp: getCurrentTimestamp() })
          getLogger().debug('SolanaService: Fetched token info from Jupiter API', {
            tokenMint: validatedAddress,
          })
          return tokenInfo
        }
      } catch (jupiterError) {
        getLogger().debug('SolanaService: Jupiter API failed', {
          tokenMint: validatedAddress,
          error: jupiterError instanceof Error ? jupiterError.message : String(jupiterError),
        })
      }
    } else {
      getLogger().debug('SolanaService: Jupiter API disabled (use ENABLE_JUPITER_API=true to enable)', {
        tokenMint: validatedAddress,
      })
    }

    // Return minimal token info if all sources fail
    const minimalInfo = {
      address: validatedAddress,
      decimals: 9, // Default to 9 decimals for Solana tokens
    }
    getLogger().debug('SolanaService: Returning minimal token info', {
      tokenMint: validatedAddress,
    })
    return minimalInfo
  } catch (error) {
    getLogger().debug('SolanaService: Failed to fetch token info', {
      tokenMint,
      error: error instanceof Error ? error.message : String(error),
    })
    // Return minimal token info if validation fails
    return {
      address: validateSolanaAddress(tokenMint),
      decimals: 9,
    }
  }
}

/**
 * Get quote for token pair from Jupiter API (with caching)
 * Note: Quotes are dynamic and time-sensitive, so cache TTL is shorter
 * @param inputMint - Input token mint address
 * @param outputMint - Output token mint address
 * @param amount - Amount to swap (in input token's smallest unit)
 */
export async function getSolanaQuote(
  inputMint: string,
  outputMint: string,
  amount: string
): Promise<{
  inputMint: string
  outputMint: string
  inAmount: string
  outAmount: string
  priceImpactPct?: number
  route?: JupiterRoutePlan[]
} | null> {
  try {
    const validatedInputMint = validateSolanaAddress(inputMint)
    const validatedOutputMint = validateSolanaAddress(outputMint)
    const cacheKey = `quote_${validatedInputMint}_${validatedOutputMint}_${amount}`

    // Check cache first (shorter TTL for quotes since they're time-sensitive)
    const cached = quoteCache.get(cacheKey)
    const QUOTE_CACHE_TTL = msToSeconds(TTL_PRESETS.THIRTY_SECONDS) // 30 seconds for quotes
    if (cached && getCurrentTimestamp() - cached.timestamp < QUOTE_CACHE_TTL) {
      getLogger().debug('SolanaService: Quote cache HIT', {
        inputMint: validatedInputMint,
        outputMint: validatedOutputMint,
      })
      return cached.data
    }

    // Only fetch from Jupiter API if explicitly enabled
    // 默认禁用 Jupiter API，优先使用本地数据源
    // 如果需要启用，可以设置 ENABLE_JUPITER_API=true
    if (process.env.ENABLE_JUPITER_API === 'true') {
      // Check rate limit before making request
      if (!checkSolanaRateLimit('general')) {
        getLogger().debug('SolanaService: Rate limit exceeded for quote API', {
          inputMint: validatedInputMint,
          outputMint: validatedOutputMint,
        })
        return null
      }

      // Determine which API to use (public API includes pump.fun support)
      const apiType = getSolanaJupiterApiType()
      const quoteApiUrl = apiType === 'public'
        ? `${JUPITER_PUBLIC_API}/quote`
        : `${JUPITER_QUOTE_API}/quote`

      try {
        const response = await axios.get<JupiterQuoteResponse>(quoteApiUrl, {
          params: {
            inputMint: validatedInputMint,
            outputMint: validatedOutputMint,
            amount,
            slippageBps: 50, // 0.5% slippage
          },
          timeout: 80, // 80ms latency requirement
        })

        const quoteData = response.data
        if (quoteData) {
          const quote: SolanaQuote = {
            inputMint: validatedInputMint,
            outputMint: validatedOutputMint,
            inAmount: quoteData.inAmount || amount,
            outAmount: quoteData.outAmount || '0',
            priceImpactPct: quoteData.priceImpactPct,
            route: quoteData.routePlan,
          }

          // Cache the result
          quoteCache.set(cacheKey, { data: quote, timestamp: getCurrentTimestamp() })
          getLogger().debug('SolanaService: Fetched quote from Jupiter API', {
            inputMint: validatedInputMint,
            outputMint: validatedOutputMint,
            apiType,
          })
          return quote
        }
      } catch (jupiterError) {
        getLogger().debug('SolanaService: Jupiter API failed for quote', {
          inputMint: validatedInputMint,
          outputMint: validatedOutputMint,
          error: jupiterError instanceof Error ? jupiterError.message : String(jupiterError),
        })
      }
    } else {
      getLogger().debug('SolanaService: Jupiter API disabled (use ENABLE_JUPITER_API=true to enable)', {
        inputMint: validatedInputMint,
        outputMint: validatedOutputMint,
      })
    }

    getLogger().debug('SolanaService: No quote data available', {
      inputMint: validatedInputMint,
      outputMint: validatedOutputMint,
    })
    return null
  } catch (error) {
    getLogger().debug('SolanaService: Failed to fetch quote', {
      inputMint,
      outputMint,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Get swap instructions from Jupiter API
 * Note: This endpoint has stricter rate limits (1 RPS)
 * @param quoteResponse - Quote response from getSolanaQuote
 * @param userPublicKey - User's Solana public key
 * @param wrapUnwrapSOL - Whether to wrap/unwrap SOL
 */
export async function getSolanaSwapInstructions(
  quoteResponse: {
    inputMint: string
    outputMint: string
    inAmount: string
    outAmount: string
    priceImpactPct?: number
    route?: JupiterRoutePlan[]
  },
  userPublicKey: string,
  wrapUnwrapSOL = false
): Promise<{
  swapTransaction: string
  lastValidBlockHeight: number
  prioritizationFeeLamports?: number
} | null> {
  try {
    const validatedUserKey = validateSolanaAddress(userPublicKey)

    // Check rate limit for swap-instructions (1 RPS)
    if (!checkSolanaRateLimit('swapInstructions')) {
      getLogger().debug('SolanaService: Rate limit exceeded for swap-instructions', {
        userPublicKey: validatedUserKey,
      })
      return null
    }

    // Only fetch from Jupiter API if explicitly enabled
    if (process.env.ENABLE_JUPITER_API === 'true') {
      // Determine which API to use (public API includes pump.fun support)
      const apiType = getSolanaJupiterApiType()
      const swapApiUrl = apiType === 'public'
        ? `${JUPITER_PUBLIC_API}/swap`
        : `${JUPITER_SWAP_API}/swap`

      try {
        const response = await axios.post(
          swapApiUrl,
          {
            quoteResponse,
            userPublicKey: validatedUserKey,
            wrapUnwrapSOL,
            dynamicComputeUnitLimit: true,
            prioritizationFeeLamports: 'auto',
          },
          {
            timeout: 80, // 80ms latency requirement
            headers: {
              'Content-Type': 'application/json',
            },
          }
        )

        const swapData = response.data
        if (swapData && swapData.swapTransaction) {
          getLogger().debug('SolanaService: Fetched swap instructions from Jupiter API', {
            userPublicKey: validatedUserKey,
            apiType,
          })
          return {
            swapTransaction: swapData.swapTransaction,
            lastValidBlockHeight: swapData.lastValidBlockHeight || 0,
            prioritizationFeeLamports: swapData.prioritizationFeeLamports,
          }
        }
      } catch (jupiterError) {
        getLogger().debug('SolanaService: Jupiter API failed for swap instructions', {
          userPublicKey: validatedUserKey,
          apiType,
          error: jupiterError instanceof Error ? jupiterError.message : String(jupiterError),
        })
      }
    } else {
      getLogger().debug('SolanaService: Jupiter API disabled (use ENABLE_JUPITER_API=true to enable)', {
        userPublicKey: validatedUserKey,
      })
    }

    getLogger().debug('SolanaService: No swap instructions available', {
      userPublicKey: validatedUserKey,
    })
    return null
  } catch (error) {
    getLogger().debug('SolanaService: Failed to fetch swap instructions', {
      userPublicKey,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * Check if chain is Solana
 */
export function isSolanaChain(chain: ChainType): boolean {
  return chain === ChainType.Solana
}

