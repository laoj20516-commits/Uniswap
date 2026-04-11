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
  console.log('\n=== ExploreStats Type Validation Results ===\n')

  if (result.success) {
    console.log('✅ Validation PASSED\n')
  } else {
    console.log('❌ Validation FAILED\n')
  }

  console.log('Statistics:')
  console.log(`  Total pools: ${result.details.poolStatsCount}`)
  console.log(`  V2 pools: ${result.details.poolStatsV2Count}`)
  console.log(`  V3 pools: ${result.details.poolStatsV3Count}`)
  console.log(`  V4 pools: ${result.details.poolStatsV4Count}`)
  console.log(`  Token stats: ${result.details.tokenStatsCount}\n`)

  console.log('V2 Validation:')
  console.log(`  Valid: ${result.details.v2Validation.valid}/${result.details.v2Validation.total}`)
  if (result.details.v2Validation.invalid > 0) {
    console.log(`  Invalid: ${result.details.v2Validation.invalid}`)
  }

  console.log('\nV3 Validation:')
  console.log(`  Valid: ${result.details.v3Validation.valid}/${result.details.v3Validation.total}`)
  if (result.details.v3Validation.invalid > 0) {
    console.log(`  Invalid: ${result.details.v3Validation.invalid}`)
  }

  console.log('\nV4 Validation:')
  console.log(`  Valid: ${result.details.v4Validation.valid}/${result.details.v4Validation.total}`)
  if (result.details.v4Validation.invalid > 0) {
    console.log(`  Invalid: ${result.details.v4Validation.invalid}`)
  }

  if (result.errors.length > 0) {
    console.log('\n❌ Errors:')
    result.errors.forEach((error) => console.log(`  - ${error}`))
  }

  if (result.warnings.length > 0) {
    console.log('\n⚠️  Warnings:')
    result.warnings.forEach((warning) => console.log(`  - ${warning}`))
  }

  console.log('\n==========================================\n')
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
    getLogger().error('Validation failed', error)
    process.exit(1)
  })
}

