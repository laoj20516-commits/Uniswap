/**
 * ExploreStats Type Verification Script
 *
 * This script verifies that the backend types match the frontend expectations
 * and performs runtime validation of the ExploreStatsResponse structure.
 */

import { getExploreStats } from './exploreStatsService.js'
import { getLogger } from '../utils/logger.js'
import {
  validateExploreStatsResponse,
  type ExploreStatsValidationResult,
} from './exploreStatsValidation.js'

/**
 * Type validation result (alias for ExploreStatsValidationResult)
 */
type ValidationResult = ExploreStatsValidationResult

/**
 * Main validation function
 * Uses the comprehensive validation from exploreStatsValidation.ts
 */
export async function verifyExploreStatsTypes(chainId?: string): Promise<ValidationResult> {
  try {
    // Fetch explore stats
    const response = await getExploreStats(chainId)
    if (!response) {
      const result: ValidationResult = {
        success: false,
        errors: ['Failed to fetch ExploreStatsResponse'],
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
      return result
    }

    // Use comprehensive validation with strict mode for verification script
    return validateExploreStatsResponse(response, {
      strict: true,
      includeWarnings: true,
      maxErrorsPerCategory: 10,
      validateTokens: true,
      validatePools: true,
    })
  } catch (error) {
    const result: ValidationResult = {
      success: false,
      errors: [`Validation error: ${error instanceof Error ? error.message : String(error)}`],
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
    return result
  }
}

/**
 * Print validation results
 */
export function printValidationResults(result: ValidationResult): void {
  const log = getLogger()
  log.info('\n=== ExploreStats Type Validation Results ===\n')

  if (result.success) {
    log.info('✅ Validation PASSED\n')
  } else {
    log.info('❌ Validation FAILED\n')
  }

  log.info('Statistics:')
  log.info(`  Total pools: ${result.details.poolStatsCount}`)
  log.info(`  V2 pools: ${result.details.poolStatsV2Count}`)
  log.info(`  V3 pools: ${result.details.poolStatsV3Count}`)
  log.info(`  V4 pools: ${result.details.poolStatsV4Count}`)
  log.info(`  Token stats: ${result.details.tokenStatsCount}\n`)

  log.info('V2 Validation:')
  log.info(`  Valid: ${result.details.v2Validation.valid}/${result.details.v2Validation.total}`)
  if (result.details.v2Validation.invalid > 0) {
    log.info(`  Invalid: ${result.details.v2Validation.invalid}`)
  }

  log.info('\nV3 Validation:')
  log.info(`  Valid: ${result.details.v3Validation.valid}/${result.details.v3Validation.total}`)
  if (result.details.v3Validation.invalid > 0) {
    log.info(`  Invalid: ${result.details.v3Validation.invalid}`)
  }

  log.info('\nV4 Validation:')
  log.info(`  Valid: ${result.details.v4Validation.valid}/${result.details.v4Validation.total}`)
  if (result.details.v4Validation.invalid > 0) {
    log.info(`  Invalid: ${result.details.v4Validation.invalid}`)
  }

  if (result.errors.length > 0) {
    log.info('\n❌ Errors:')
    result.errors.forEach((error) => log.info(`  - ${error}`))
  }

  if (result.warnings.length > 0) {
    log.warn('\n⚠️  Warnings:')
    result.warnings.forEach((warning) => log.warn(`  - ${warning}`))
  }

  log.info('\n==========================================\n')
}

/**
 * Run validation (can be called from CLI or tests)
 */
export async function runValidation(chainId?: string): Promise<void> {
  getLogger().info('Starting ExploreStats type validation', { chainId })
  const result = await verifyExploreStatsTypes(chainId)
  printValidationResults(result)

  if (!result.success) {
    process.exit(1)
  }
}

// If run directly
const invokedAsMainModule =
  typeof process.argv[1] === 'string' &&
  (process.argv[1].endsWith('verifyExploreStatsTypes.ts') || process.argv[1].endsWith('verifyExploreStatsTypes.js'))

if (invokedAsMainModule) {
  const chainId = process.argv[2]
  runValidation(chainId).catch((error) => {
    getLogger().error('Validation failed', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
    process.exit(1)
  })
}

