/**
 * TRM (Token Risk Management) Service
 *
 * Service for screening addresses for risk management purposes.
 * This service provides address screening functionality to determine if an address should be blocked.
 *
 * Features:
 * - Local whitelist/blacklist
 * - External TRM API integration (e.g., TRM Labs)
 * - Chain-specific risk databases
 * - On-chain analysis for suspicious patterns
 * - Caching with configurable TTL
 */

import { getLogger } from '../../../utils/logger.js'
import { isE2eTrmHealthProbeAddress } from '../../../constants/e2eHealthProbes.js'
import { getCached, setCached } from '../../../graphql/utils/graphQLcache.js'
import { CacheKeys } from '../../../graphql/utils/CacheKeyBuilder.js'
import { CACHE_TTL } from '../../../graphql/utils/CacheTTL.js'
import { msToSeconds } from '../../../graphql/utils/CacheTTL.js'
import { DEFAULT_TRM_CONFIG as TRM_SERVICE_CONFIG, type TrmServiceConfig } from '../config/trmConfig.js'
import { screenAddressWithExternalApi } from './trmApiClient.js'
import { getRiskDatabaseEntry } from './chainRiskDatabase.js'
import { analyzeOnChain } from './onChainAnalysis.js'
import type { Chain } from '../../../types/chain.js'

/**
 * TRM Screen Response
 */
export interface TrmScreenResponse {
  block: boolean
}

/**
 * TRM Screen Request
 */
export interface TrmScreenRequest {
  address: string
  /** Optional chain identifier for chain-specific checks */
  chain?: Chain | string
}

/**
 * TRM screen options (cache, validation, local lists).
 * For full service config (external API, risk DB, on-chain) see TrmServiceConfig in config/trmConfig.ts.
 */
export interface TrmScreenOptions {
  /** Enable caching of screening results */
  enableCache: boolean
  /** Cache TTL in seconds */
  cacheTTL: number
  /** Enable strict address format validation */
  strictValidation: boolean
  /** List of known malicious addresses (for local blocking) */
  blockedAddresses: Set<string>
  /** List of known safe addresses (whitelist) */
  whitelistedAddresses: Set<string>
}

/** @deprecated Use TrmScreenOptions for screen options or TrmServiceConfig from config/trmConfig.ts for full config */
export type TrmConfig = TrmScreenOptions

/**
 * Default TRM screen options
 */
const DEFAULT_TRM_CONFIG: TrmScreenOptions = {
  enableCache: true,
  cacheTTL: msToSeconds(CACHE_TTL.TRM_SCREEN), // Convert milliseconds to seconds
  strictValidation: false, // Allow non-standard address formats for compatibility
  blockedAddresses: new Set<string>(), // Empty by default, can be populated from config
  whitelistedAddresses: new Set<string>(), // Empty by default, can be populated from config
}

/**
 * Validate address format
 *
 * @param address - Address to validate
 * @param strict - If true, only allow standard Ethereum addresses
 * @returns True if address format is valid
 */
export function validateAddressFormat(address: string, strict = false): boolean {
  const trimmed = address.trim().toLowerCase()

  // Standard Ethereum address format (0x followed by 40 hex characters)
  if (/^0x[a-f0-9]{40}$/.test(trimmed)) {
    return true
  }

  // If strict validation is disabled, allow other formats for compatibility
  if (!strict) {
    // Native token addresses
    if (trimmed === 'native' || trimmed === 'eth') {
      return true
    }
    // Other common formats (e.g., ENS names, other chain addresses)
    // We allow them but log a warning
    if (trimmed.length > 0 && trimmed.length <= 100) {
      return true
    }
  }

  return false
}

/**
 * Screen an address for risk management
 *
 * This function checks if an address should be blocked based on:
 * 1. Local whitelist/blacklist
 * 2. Cached results
 * 3. Future: External TRM API integration
 *
 * @param request - TRM screen request containing address
 * @param config - Optional TRM configuration
 * @returns TRM screen response indicating if address should be blocked
 */
export async function screenAddress(
  request: TrmScreenRequest,
  config: Partial<TrmScreenOptions> = {}
): Promise<TrmScreenResponse> {
  // Merge with default config for backward compatibility
  const finalConfig: TrmScreenOptions = {
    enableCache: config.enableCache ?? DEFAULT_TRM_CONFIG.enableCache,
    cacheTTL: config.cacheTTL ?? DEFAULT_TRM_CONFIG.cacheTTL,
    strictValidation: config.strictValidation ?? DEFAULT_TRM_CONFIG.strictValidation,
    blockedAddresses: config.blockedAddresses ?? DEFAULT_TRM_CONFIG.blockedAddresses,
    whitelistedAddresses: config.whitelistedAddresses ?? DEFAULT_TRM_CONFIG.whitelistedAddresses,
  }

  // Load TRM service configuration for advanced features
  const serviceConfig: TrmServiceConfig = TRM_SERVICE_CONFIG
  const { address } = request

  // Validate address
  if (!address || typeof address !== 'string') {
    throw new Error('Invalid address: address must be a non-empty string')
  }

  const trimmedAddress = address.trim().toLowerCase()

  if (!trimmedAddress || trimmedAddress.length === 0) {
    throw new Error('Invalid address: address cannot be empty')
  }

  // Validate address format
  const isValidFormat = validateAddressFormat(trimmedAddress, finalConfig.strictValidation)
  if (!isValidFormat) {
    getLogger().warn('TRM screen: Invalid address format', {
      address: trimmedAddress,
      strictValidation: finalConfig.strictValidation,
    })
    // Don't block based on format alone, but log warning
  }

  // Check cache first if enabled
  if (finalConfig.enableCache) {
    const cacheKey = CacheKeys.trmScreen({ address: trimmedAddress })
    const cached = getCached<TrmScreenResponse>(cacheKey)
    if (cached) {
      getLogger().debug('TRM screen: Cache HIT', {
        address: trimmedAddress,
        block: cached.block,
        cacheKey,
      })
      return cached
    }
  }

  // Check whitelist first (whitelisted addresses are never blocked)
  if (finalConfig.whitelistedAddresses.has(trimmedAddress)) {
    const response: TrmScreenResponse = { block: false }

    // Cache the result
    if (finalConfig.enableCache) {
      const cacheKey = CacheKeys.trmScreen({ address: trimmedAddress })
      setCached(cacheKey, response, finalConfig.cacheTTL)
    }

    getLogger().debug('TRM screen: Address whitelisted', {
      address: trimmedAddress,
    })
    return response
  }

  // Check blacklist (blocked addresses are always blocked)
  if (finalConfig.blockedAddresses.has(trimmedAddress)) {
    const response: TrmScreenResponse = { block: true }

    // Cache the result
    if (finalConfig.enableCache) {
      const cacheKey = CacheKeys.trmScreen({ address: trimmedAddress })
      setCached(cacheKey, response, finalConfig.cacheTTL)
    }

    getLogger().warn('TRM screen: Address blocked (blacklist)', {
      address: trimmedAddress,
    })
    return response
  }

  // Step 3: Check chain-specific risk database
  if (serviceConfig.chainRiskDatabase.enabled && request.chain) {
    try {
      const riskEntry = await getRiskDatabaseEntry(
        trimmedAddress,
        request.chain,
        serviceConfig.chainRiskDatabase
      )

      if (riskEntry) {
        const response: TrmScreenResponse = { block: riskEntry.block }

        // Cache the result
        if (finalConfig.enableCache) {
          const cacheKey = CacheKeys.trmScreen({ address: trimmedAddress })
          setCached(cacheKey, response, finalConfig.cacheTTL)
        }

        getLogger().info('TRM screen: Address found in chain risk database', {
          address: trimmedAddress,
          chain: request.chain,
          riskLevel: riskEntry.riskLevel,
          categories: riskEntry.categories,
          block: riskEntry.block,
        })

        return response
      }
    } catch (error) {
      getLogger().warn('TRM screen: Chain risk database check failed', {
        error: error instanceof Error ? error.message : String(error),
        address: trimmedAddress,
        chain: request.chain,
      })
      // Continue to next check
    }
  }

  // Step 4: Check external TRM API
  if (serviceConfig.externalApi.enabled) {
    try {
      const apiResponse = await screenAddressWithExternalApi(
        {
          address: trimmedAddress,
          chain: request.chain,
        },
        serviceConfig.externalApi
      )

      if (apiResponse) {
        // If API returned an error (like 404), log it but continue to next check
        if (apiResponse.error) {
          getLogger().warn('TRM screen: External API returned error, falling back to next check', {
            address: trimmedAddress,
            error: apiResponse.error,
            block: apiResponse.block,
          })
          // Don't return here - continue to next check (on-chain analysis)
          // This allows graceful degradation when external API is unavailable
        } else {
          // API returned valid response
          const response: TrmScreenResponse = { block: apiResponse.block }

          // Cache the result
          if (finalConfig.enableCache) {
            const cacheKey = CacheKeys.trmScreen({ address: trimmedAddress })
            setCached(cacheKey, response, finalConfig.cacheTTL)
          }

          getLogger().info('TRM screen: External API screening completed', {
            address: trimmedAddress,
            block: apiResponse.block,
            riskScore: apiResponse.riskScore,
            riskCategories: apiResponse.riskCategories,
          })

          return response
        }
      }
    } catch (error) {
      getLogger().warn('TRM screen: External API check failed, falling back to next check', {
        error: error instanceof Error ? error.message : String(error),
        address: trimmedAddress,
      })
      // Continue to next check (on-chain analysis) for graceful degradation
    }
  }

  // Step 5: Perform on-chain analysis
  if (serviceConfig.onChainAnalysis.enabled && request.chain) {
    try {
      const analysisResult = await analyzeOnChain(
        trimmedAddress,
        request.chain,
        serviceConfig.onChainAnalysis
      )

      if (analysisResult) {
        const response: TrmScreenResponse = { block: analysisResult.block }

        // Cache the result
        if (finalConfig.enableCache) {
          const cacheKey = CacheKeys.trmScreen({ address: trimmedAddress })
          setCached(cacheKey, response, finalConfig.cacheTTL)
        }

        getLogger().info('TRM screen: On-chain analysis completed', {
          address: trimmedAddress,
          chain: request.chain,
          block: analysisResult.block,
          riskScore: analysisResult.riskScore,
          suspiciousPatterns: analysisResult.suspiciousPatterns,
          transactionCount: analysisResult.transactionCount,
        })

        return response
      }
    } catch (error) {
      getLogger().warn('TRM screen: On-chain analysis failed', {
        error: error instanceof Error ? error.message : String(error),
        address: trimmedAddress,
        chain: request.chain,
      })
      // Continue to default response
    }
  }

  // Default: No block (if all checks pass or are disabled)
  const response: TrmScreenResponse = { block: false }

  // Cache the result
  if (finalConfig.enableCache) {
    const cacheKey = CacheKeys.trmScreen({ address: trimmedAddress })
    setCached(cacheKey, response, finalConfig.cacheTTL)
  }

  if (!isE2eTrmHealthProbeAddress(trimmedAddress)) {
    getLogger().debug('TRM screen: screening passed (block=false)', {
      address: trimmedAddress,
      chain: request.chain,
      checksPerformed: {
        chainRiskDatabase: serviceConfig.chainRiskDatabase.enabled,
        externalApi: serviceConfig.externalApi.enabled,
        onChainAnalysis: serviceConfig.onChainAnalysis.enabled,
      },
    })
  }

  return response
}

/**
 * Batch screen multiple addresses
 *
 * @param requests - Array of TRM screen requests
 * @param config - Optional TRM configuration
 * @returns Array of TRM screen responses
 */
export async function screenAddresses(
  requests: TrmScreenRequest[],
  config: Partial<TrmScreenOptions> = {}
): Promise<TrmScreenResponse[]> {
  return Promise.all(requests.map((request) => screenAddress(request, config)))
}

