/**
 * ExploreStats Validation Utilities
 *
 * Provides comprehensive validation functions for ExploreStatsResponse and its components.
 * Can be used for runtime validation, type checking, and data integrity verification.
 */

import type {
  ExploreStatsResponse,
  PoolStats,
  PoolStatsV2,
  PoolStatsV3,
  PoolStatsV4,
  LocalTokenData,
  V2Pair,
  V3Pool,
  V4Pool,
  LocalPoolData,
  FeeData,
  ProtectionInfo,
  ProtocolVersion,
} from './exploreStatsService.types.js'
import { ProtocolVersion as ProtocolVersionEnum } from '../types/graphql.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { getLogger } from '../utils/logger.js'

/**
 * Validation result for a single item
 */
export interface ItemValidationResult {
  valid: boolean
  errors: string[]
  warnings: string[]
}

/**
 * Validation result for pools by version
 */
export interface PoolVersionValidation {
  total: number
  valid: number
  invalid: number
  errors: string[]
  warnings: string[]
}

/**
 * Comprehensive validation result
 */
export interface ExploreStatsValidationResult {
  success: boolean
  errors: string[]
  warnings: string[]
  details: {
    poolStatsCount: number
    poolStatsV2Count: number
    poolStatsV3Count: number
    poolStatsV4Count: number
    tokenStatsCount: number
    v2Validation: PoolVersionValidation
    v3Validation: PoolVersionValidation
    v4Validation: PoolVersionValidation
    tokenValidation: {
      total: number
      valid: number
      invalid: number
      errors: string[]
      warnings: string[]
    }
  }
}

/**
 * Validation options
 */
export interface ValidationOptions {
  /** Validate all fields (default: true) */
  strict?: boolean
  /** Include warnings for non-critical issues (default: true) */
  includeWarnings?: boolean
  /** Maximum number of errors to report per category (default: 10) */
  maxErrorsPerCategory?: number
  /** Validate token stats (default: true) */
  validateTokens?: boolean
  /** Validate pool stats (default: true) */
  validatePools?: boolean
}

const DEFAULT_OPTIONS: Required<ValidationOptions> = {
  strict: true,
  includeWarnings: true,
  maxErrorsPerCategory: 10,
  validateTokens: true,
  validatePools: true,
}

/**
 * Validate a single pool stat based on its protocol version
 */
export function validatePoolStat(
  pool: PoolStatsV2 | PoolStatsV3 | PoolStatsV4 | V2Pair | V3Pool | V4Pool | LocalPoolData,
  expectedVersion: ProtocolVersionEnum | 'V2' | 'V3' | 'V4' | undefined,
  options: ValidationOptions = {}
): ItemValidationResult {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const errors: string[] = []
  const warnings: string[] = []

  // Check protocol version matches
  if ('protocolVersion' in pool && pool.protocolVersion !== expectedVersion) {
    errors.push(`Expected protocolVersion '${expectedVersion}', got '${pool.protocolVersion}'`)
  }

  // Convert expectedVersion to string for comparison to avoid type narrowing issues
  const expectedVersionStr = expectedVersion === ProtocolVersionEnum.V2 ? 'V2'
    : expectedVersion === ProtocolVersionEnum.V3 ? 'V3'
    : expectedVersion === ProtocolVersionEnum.V4 ? 'V4'
    : String(expectedVersion)

  // Version-specific validations
  if (expectedVersionStr === 'V2') {
    const v2Pool = pool as PoolStatsV2
    // V2 should not have poolId, feeTier, or hook
    if ('poolId' in v2Pool && v2Pool.poolId !== undefined) {
      errors.push('V2 pool should not have poolId field')
    }
    if ('feeTier' in v2Pool && v2Pool.feeTier !== undefined) {
      errors.push('V2 pool should not have feeTier field')
    }
    if ('hook' in v2Pool && v2Pool.hook !== undefined) {
      errors.push('V2 pool should not have hook field')
    }
  }

  if (expectedVersionStr === 'V3') {
    const v3Pool = pool as PoolStatsV3
    // V3 should have feeTier, but not poolId or hook
    if (v3Pool.feeTier === undefined || v3Pool.feeTier === null) {
      errors.push('V3 pool must have feeTier field')
    }
    if ('poolId' in v3Pool && v3Pool.poolId !== undefined) {
      errors.push('V3 pool should not have poolId field')
    }
    if ('hook' in v3Pool && v3Pool.hook !== undefined) {
      errors.push('V3 pool should not have hook field')
    }
  }

  if (expectedVersionStr === 'V4') {
    const v4Pool = pool as PoolStatsV4
    // V4 must have poolId, feeTier, and hook
    if (!v4Pool.poolId) {
      errors.push('V4 pool must have poolId field')
    }
    if (v4Pool.feeTier === undefined || v4Pool.feeTier === null) {
      errors.push('V4 pool must have feeTier field')
    }
    if (v4Pool.hook === undefined) {
      errors.push('V4 pool must have hook field (can be null)')
    }
  }

  // Common validations
  if ('id' in pool && !pool.id) {
    errors.push('Pool must have id field')
  }
  if ('chain' in pool && !pool.chain) {
    errors.push('Pool must have chain field')
  }
  if ('address' in pool && !pool.address) {
    errors.push('Pool must have address field')
  }

  // Validate address format
  if ('address' in pool && pool.address) {
    const protocolVersion = 'protocolVersion' in pool ? pool.protocolVersion : expectedVersion
    const sanitized = AddressValidator.sanitizePool(pool.address, protocolVersion as ProtocolVersion | 'V2' | 'V3' | 'V4' | undefined)
    if (!sanitized) {
      errors.push(`Invalid pool address format: ${pool.address}`)
    }
  }

  // Validate totalLiquidity
  if ('totalLiquidity' in pool && pool.totalLiquidity !== undefined && pool.totalLiquidity !== null) {
    if (typeof pool.totalLiquidity === 'object' && 'value' in pool.totalLiquidity) {
      if (pool.totalLiquidity.value === undefined || pool.totalLiquidity.value === null || pool.totalLiquidity.value === '') {
        errors.push('Pool must have totalLiquidity.value field')
      }
    } else if (typeof pool.totalLiquidity !== 'object') {
      errors.push('Pool totalLiquidity must be an object with value field')
    }
  }

  // Validate volume1Day
  if ('volume1Day' in pool && pool.volume1Day !== undefined && pool.volume1Day !== null) {
    if (typeof pool.volume1Day === 'object' && 'value' in pool.volume1Day) {
      if (pool.volume1Day.value === undefined || pool.volume1Day.value === null || pool.volume1Day.value === '') {
        if (opts.strict) {
          errors.push('Pool must have volume1Day.value field')
        } else if (opts.includeWarnings) {
          warnings.push('Pool volume1Day.value is missing or empty')
        }
      }
    } else if (opts.strict && typeof pool.volume1Day !== 'object') {
      errors.push('Pool volume1Day must be an object with value field')
    }
  }

  // Validate volume30Day
  if ('volume30Day' in pool && pool.volume30Day !== undefined && pool.volume30Day !== null) {
    if (typeof pool.volume30Day === 'object' && 'value' in pool.volume30Day) {
      if (pool.volume30Day.value === undefined || pool.volume30Day.value === null || pool.volume30Day.value === '') {
        if (opts.strict) {
          errors.push('Pool must have volume30Day.value field')
        } else if (opts.includeWarnings) {
          warnings.push('Pool volume30Day.value is missing or empty')
        }
      }
    } else if (opts.strict && typeof pool.volume30Day !== 'object') {
      errors.push('Pool volume30Day must be an object with value field')
    }
  }

  // Validate txCount
  if ('txCount' in pool && pool.txCount !== undefined && pool.txCount !== null) {
    if (typeof pool.txCount !== 'number') {
      errors.push('Pool must have txCount as number')
    } else if (pool.txCount < 0 && opts.strict) {
      errors.push('Pool txCount must be non-negative')
    }
  }

  // Validate token0 and token1
  if ('token0' in pool) {
    if (pool.token0 === null || pool.token0 === undefined) {
      if (opts.includeWarnings) {
        warnings.push('Pool token0 is null or undefined')
      }
    } else if (opts.strict) {
      if (!pool.token0.id || !pool.token0.address) {
        errors.push('Pool token0 must have id and address fields')
      }
    }
  }

  if ('token1' in pool) {
    if (pool.token1 === null || pool.token1 === undefined) {
      if (opts.includeWarnings) {
        warnings.push('Pool token1 is null or undefined')
      }
    } else if (opts.strict) {
      if (!pool.token1.id || !pool.token1.address) {
        errors.push('Pool token1 must have id and address fields')
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Validate a single token stat
 */
export function validateTokenStat(
  token: LocalTokenData,
  options: ValidationOptions = {}
): ItemValidationResult {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const errors: string[] = []
  const warnings: string[] = []

  // Required fields
  if (!token.chain) {
    errors.push('Token must have chain field')
  }
  if (!token.address) {
    errors.push('Token must have address field')
  }
  if (!token.symbol) {
    if (opts.strict) {
      errors.push('Token must have symbol field')
    } else if (opts.includeWarnings) {
      warnings.push('Token symbol is missing')
    }
  }

  // Validate address format
  if (token.address) {
    const sanitized = AddressValidator.sanitize(token.address)
    if (!sanitized) {
      errors.push(`Invalid token address format: ${token.address}`)
    }
  }

  // Validate price
  if (token.price !== undefined && token.price !== null) {
    if (typeof token.price === 'object' && 'value' in token.price) {
      if (token.price.value === undefined || token.price.value === null) {
        if (opts.strict) {
          errors.push('Token price.value is missing')
        } else if (opts.includeWarnings) {
          warnings.push('Token price.value is missing')
        }
      }
    } else if (opts.strict && typeof token.price !== 'object') {
      errors.push('Token price must be an object with value field')
    }
  }

  // Validate volume1Day
  if (token.volume1Day !== undefined && token.volume1Day !== null) {
    if (typeof token.volume1Day === 'object' && 'value' in token.volume1Day) {
      if (token.volume1Day.value === undefined || token.volume1Day.value === null) {
        if (opts.includeWarnings) {
          warnings.push('Token volume1Day.value is missing')
        }
      }
    }
  }

  // Validate project.tokens if present
  if (token.project?.tokens && Array.isArray(token.project.tokens)) {
    for (let i = 0; i < token.project.tokens.length; i++) {
      const projectToken = token.project.tokens[i]
      if (!projectToken) {continue}

      // Validate feeData structure if present
      if (projectToken.feeData) {
        if (typeof projectToken.feeData !== 'object') {
          errors.push(`Token project.tokens[${i}].feeData must be an object`)
        } else {
          const feeData = projectToken.feeData as FeeData
          if (feeData.buyFeeBps !== undefined && feeData.buyFeeBps !== null && typeof feeData.buyFeeBps !== 'string') {
            errors.push(`Token project.tokens[${i}].feeData.buyFeeBps must be a string`)
          }
          if (feeData.sellFeeBps !== undefined && feeData.sellFeeBps !== null && typeof feeData.sellFeeBps !== 'string') {
            errors.push(`Token project.tokens[${i}].feeData.sellFeeBps must be a string`)
          }
        }
      }

      // Validate protectionInfo structure if present
      if (projectToken.protectionInfo) {
        if (typeof projectToken.protectionInfo !== 'object') {
          errors.push(`Token project.tokens[${i}].protectionInfo must be an object`)
        } else {
          const protectionInfo = projectToken.protectionInfo as ProtectionInfo
          if (protectionInfo.result && !['UNKNOWN', 'MALICIOUS', 'BENIGN', 'SPAM', 'WARNING'].includes(protectionInfo.result)) {
            errors.push(`Token project.tokens[${i}].protectionInfo.result has invalid value: ${protectionInfo.result}`)
          }
          if (protectionInfo.blockaidFees && typeof protectionInfo.blockaidFees !== 'object') {
            errors.push(`Token project.tokens[${i}].protectionInfo.blockaidFees must be an object`)
          }
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Validate pools by version
 */
export function validatePoolsByVersion(
  pools: PoolStats[],
  expectedVersion: 'V2' | 'V3' | 'V4',
  options: ValidationOptions = {}
): PoolVersionValidation {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const validation: PoolVersionValidation = {
    total: pools.length,
    valid: 0,
    invalid: 0,
    errors: [],
    warnings: [],
  }

  for (const pool of pools) {
    // Extract actual pool data from wrapper objects
    let actualPool: PoolStatsV2 | PoolStatsV3 | PoolStatsV4 | V2Pair | V3Pool | V4Pool | LocalPoolData

    // Handle wrapper objects
    if ('pair' in pool && pool.pair) {
      actualPool = pool.pair as V2Pair
    } else if ('pool' in pool && pool.pool) {
      actualPool = pool.pool as V3Pool | V4Pool
    } else {
      // Direct pool data (PoolStatsV2 | PoolStatsV3 | PoolStatsV4)
      actualPool = pool as PoolStatsV2 | PoolStatsV3 | PoolStatsV4
    }

    const result = validatePoolStat(actualPool, expectedVersion, options)
    if (result.valid) {
      validation.valid++
    } else {
      validation.invalid++
      const poolId = 'id' in actualPool ? actualPool.id : 'unknown'
      validation.errors.push(...result.errors.map((err) => `Pool ${poolId}: ${err}`))
    }
    if (result.warnings.length > 0 && opts.includeWarnings) {
      const poolId = 'id' in actualPool ? actualPool.id : 'unknown'
      validation.warnings.push(...result.warnings.map((warn) => `Pool ${poolId}: ${warn}`))
    }
  }

  // Limit error output
  if (validation.errors.length > opts.maxErrorsPerCategory) {
    validation.errors = validation.errors.slice(0, opts.maxErrorsPerCategory)
    validation.errors.push(`... and ${validation.total - opts.maxErrorsPerCategory} more errors`)
  }

  return validation
}

/**
 * Validate token stats
 */
export function validateTokenStats(
  tokens: LocalTokenData[],
  options: ValidationOptions = {}
): PoolVersionValidation {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const validation: PoolVersionValidation = {
    total: tokens.length,
    valid: 0,
    invalid: 0,
    errors: [],
    warnings: [],
  }

  for (const token of tokens) {
    const result = validateTokenStat(token, options)
    if (result.valid) {
      validation.valid++
    } else {
      validation.invalid++
      const tokenId = token.id || token.address || 'unknown'
      validation.errors.push(...result.errors.map((err) => `Token ${tokenId}: ${err}`))
    }
    if (result.warnings.length > 0 && opts.includeWarnings) {
      const tokenId = token.id || token.address || 'unknown'
      validation.warnings.push(...result.warnings.map((warn) => `Token ${tokenId}: ${warn}`))
    }
  }

  // Limit error output
  if (validation.errors.length > opts.maxErrorsPerCategory) {
    validation.errors = validation.errors.slice(0, opts.maxErrorsPerCategory)
    validation.errors.push(`... and ${validation.total - opts.maxErrorsPerCategory} more errors`)
  }

  return validation
}

/**
 * Validate ExploreStatsResponse
 * This is the main validation function that can be used in production code
 */
export function validateExploreStatsResponse(
  response: ExploreStatsResponse | null | undefined,
  options: ValidationOptions = {}
): ExploreStatsValidationResult {
  const opts = { ...DEFAULT_OPTIONS, ...options }
  const result: ExploreStatsValidationResult = {
    success: true,
    errors: [],
    warnings: [],
    details: {
      poolStatsCount: 0,
      poolStatsV2Count: 0,
      poolStatsV3Count: 0,
      poolStatsV4Count: 0,
      tokenStatsCount: 0,
      v2Validation: { total: 0, valid: 0, invalid: 0, errors: [], warnings: [] },
      v3Validation: { total: 0, valid: 0, invalid: 0, errors: [], warnings: [] },
      v4Validation: { total: 0, valid: 0, invalid: 0, errors: [], warnings: [] },
      tokenValidation: { total: 0, valid: 0, invalid: 0, errors: [], warnings: [] },
    },
  }

  if (!response || !response.stats) {
    result.errors.push('ExploreStatsResponse or stats is null or undefined')
    result.success = false
    return result
  }

  const { stats } = response

  // Extract counts
  result.details.poolStatsCount = stats.poolStats?.length || 0
  result.details.poolStatsV2Count = stats.poolStatsV2?.length || 0
  result.details.poolStatsV3Count = stats.poolStatsV3?.length || 0
  result.details.poolStatsV4Count = stats.poolStatsV4?.length || 0
  result.details.tokenStatsCount = stats.tokenStats?.length || 0

  // Validate pools if enabled
  if (opts.validatePools) {
    // Validate V2 pools
    if (stats.poolStatsV2 && stats.poolStatsV2.length > 0) {
      result.details.v2Validation = validatePoolsByVersion(stats.poolStatsV2 as PoolStats[], 'V2', options)
      if (result.details.v2Validation.invalid > 0) {
        result.errors.push(
          `V2 pools validation failed: ${result.details.v2Validation.invalid}/${result.details.v2Validation.total} invalid`
        )
        result.errors.push(...result.details.v2Validation.errors)
        result.success = false
      }
      if (result.details.v2Validation.warnings.length > 0 && opts.includeWarnings) {
        result.warnings.push(...result.details.v2Validation.warnings)
      }
    }

    // Validate V3 pools
    if (stats.poolStatsV3 && stats.poolStatsV3.length > 0) {
      result.details.v3Validation = validatePoolsByVersion(stats.poolStatsV3 as PoolStats[], 'V3', options)
      if (result.details.v3Validation.invalid > 0) {
        result.errors.push(
          `V3 pools validation failed: ${result.details.v3Validation.invalid}/${result.details.v3Validation.total} invalid`
        )
        result.errors.push(...result.details.v3Validation.errors)
        result.success = false
      }
      if (result.details.v3Validation.warnings.length > 0 && opts.includeWarnings) {
        result.warnings.push(...result.details.v3Validation.warnings)
      }
    }

    // Validate V4 pools
    if (stats.poolStatsV4 && stats.poolStatsV4.length > 0) {
      result.details.v4Validation = validatePoolsByVersion(stats.poolStatsV4 as PoolStats[], 'V4', options)
      if (result.details.v4Validation.invalid > 0) {
        result.errors.push(
          `V4 pools validation failed: ${result.details.v4Validation.invalid}/${result.details.v4Validation.total} invalid`
        )
        result.errors.push(...result.details.v4Validation.errors)
        result.success = false
      }
      if (result.details.v4Validation.warnings.length > 0 && opts.includeWarnings) {
        result.warnings.push(...result.details.v4Validation.warnings)
      }
    }

    // Validate poolStats (union type) consistency
    if (stats.poolStats && stats.poolStats.length > 0) {
      const v2InUnion = stats.poolStats.filter((p) => {
        if ('pair' in p && p.pair) {return false}
        if ('pool' in p && p.pool) {return false}
        return 'protocolVersion' in p && p.protocolVersion === 'V2'
      }).length
      const v3InUnion = stats.poolStats.filter((p) => {
        if ('pair' in p && p.pair) {return false}
        if ('pool' in p && p.pool) {return false}
        return 'protocolVersion' in p && p.protocolVersion === 'V3'
      }).length
      const v4InUnion = stats.poolStats.filter((p) => {
        if ('pair' in p && p.pair) {return false}
        if ('pool' in p && p.pool) {return false}
        return 'protocolVersion' in p && p.protocolVersion === 'V4'
      }).length

      if (v2InUnion + v3InUnion + v4InUnion !== stats.poolStats.length) {
        if (opts.includeWarnings) {
          result.warnings.push(
            `poolStats contains pools with unexpected protocolVersion: ${stats.poolStats.length - (v2InUnion + v3InUnion + v4InUnion)} pools`
          )
        }
      }

      // Check consistency
      if (v2InUnion !== result.details.poolStatsV2Count && opts.includeWarnings) {
        result.warnings.push(
          `V2 pools count mismatch: poolStats has ${v2InUnion}, poolStatsV2 has ${result.details.poolStatsV2Count}`
        )
      }
      if (v3InUnion !== result.details.poolStatsV3Count && opts.includeWarnings) {
        result.warnings.push(
          `V3 pools count mismatch: poolStats has ${v3InUnion}, poolStatsV3 has ${result.details.poolStatsV3Count}`
        )
      }
      if (v4InUnion !== result.details.poolStatsV4Count && opts.includeWarnings) {
        result.warnings.push(
          `V4 pools count mismatch: poolStats has ${v4InUnion}, poolStatsV4 has ${result.details.poolStatsV4Count}`
        )
      }
    }
  }

  // Validate tokens if enabled
  if (opts.validateTokens && stats.tokenStats && Array.isArray(stats.tokenStats) && stats.tokenStats.length > 0) {
    result.details.tokenValidation = validateTokenStats(stats.tokenStats, options)
    if (result.details.tokenValidation.invalid > 0) {
      result.errors.push(
        `Token stats validation failed: ${result.details.tokenValidation.invalid}/${result.details.tokenValidation.total} invalid`
      )
      result.errors.push(...result.details.tokenValidation.errors)
      result.success = false
    }
    if (result.details.tokenValidation.warnings.length > 0 && opts.includeWarnings) {
      result.warnings.push(...result.details.tokenValidation.warnings)
    }
  } else if (opts.validateTokens && (!stats.tokenStats || stats.tokenStats.length === 0)) {
    if (opts.includeWarnings) {
      result.warnings.push('No tokenStats found in response')
    }
  }

  return result
}

/**
 * Lightweight validation - only checks critical fields
 * Suitable for production use where performance is important
 */
export function validateExploreStatsResponseLightweight(
  response: ExploreStatsResponse | null | undefined
): { valid: boolean; error?: string } {
  if (!response || !response.stats) {
    return { valid: false, error: 'ExploreStatsResponse or stats is null or undefined' }
  }

  const { stats } = response

  // Check that at least one pool or token stat exists
  const hasPools =
    (stats.poolStats && stats.poolStats.length > 0) ||
    (stats.poolStatsV2 && stats.poolStatsV2.length > 0) ||
    (stats.poolStatsV3 && stats.poolStatsV3.length > 0) ||
    (stats.poolStatsV4 && stats.poolStatsV4.length > 0)

  const hasTokens = stats.tokenStats && stats.tokenStats.length > 0

  if (!hasPools && !hasTokens) {
    return { valid: false, error: 'ExploreStatsResponse contains no pool or token stats' }
  }

  return { valid: true }
}

/**
 * Log validation results (for debugging/monitoring)
 */
export function logValidationResults(
  result: ExploreStatsValidationResult,
  context?: string
): void {
  const prefix = context ? `[${context}] ` : ''

  if (result.success) {
    getLogger().info(`${prefix}ExploreStats validation passed`, {
      poolStatsCount: result.details.poolStatsCount,
      tokenStatsCount: result.details.tokenStatsCount,
      warnings: result.warnings.length,
    })
  } else {
    getLogger().warn(`${prefix}ExploreStats validation failed`, {
      errors: result.errors.length,
      warnings: result.warnings.length,
      poolStatsCount: result.details.poolStatsCount,
      tokenStatsCount: result.details.tokenStatsCount,
      firstErrors: result.errors.slice(0, 5),
    })
  }

  if (result.warnings.length > 0) {
    getLogger().debug(`${prefix}ExploreStats validation warnings`, {
      warnings: result.warnings.slice(0, 10),
    })
  }
}

