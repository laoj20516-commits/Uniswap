/**
 * Validate converted localTransactions.json data
 *
 * This script validates that the converted data:
 * 1. Has all required fields (token0, token1, account, usdValue)
 * 2. token0 address < token1 address (sorted correctly)
 * 3. Quantity signs are correct (negative for tokenIn, positive for tokenOut)
 * 4. Data integrity (no missing fields, valid values)
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const CONVERTED_FILE = path.resolve(__dirname, '../web/localTransactions.converted.json')

interface ConvertedTransaction {
  id: string
  hash: string
  chain: string
  type: string
  account: string
  token0: {
    address: string
    symbol?: string
  }
  token0Quantity: string
  token1: {
    address: string
    symbol?: string
  }
  token1Quantity: string
  usdValue: {
    value: number
    currency: string
  }
  protocolVersion?: string
}

interface ValidationResult {
  total: number
  valid: number
  errors: Array<{
    id: string
    issue: string
    details?: any
  }>
  warnings: Array<{
    id: string
    issue: string
    details?: any
  }>
}

/**
 * Normalize address for comparison
 */
function normalizeAddress(address: string | undefined | null): string {
  if (!address) return ''
  return address.toLowerCase()
}

/**
 * Compare two addresses
 */
function compareAddresses(a: string, b: string): number {
  const addrA = normalizeAddress(a)
  const addrB = normalizeAddress(b)
  if (addrA < addrB) return -1
  if (addrA > addrB) return 1
  return 0
}

/**
 * Validate a single transaction
 */
function validateTransaction(tx: ConvertedTransaction, index: number): {
  valid: boolean
  errors: string[]
  warnings: string[]
} {
  const errors: string[] = []
  const warnings: string[] = []

  // 1. Check required fields
  if (!tx.id) errors.push('Missing id')
  if (!tx.hash) errors.push('Missing hash')
  if (!tx.account) errors.push('Missing account')
  if (!tx.token0) errors.push('Missing token0')
  if (!tx.token1) errors.push('Missing token1')
  if (!tx.token0Quantity) errors.push('Missing token0Quantity')
  if (!tx.token1Quantity) errors.push('Missing token1Quantity')
  if (!tx.usdValue) errors.push('Missing usdValue')

  // 2. Check token addresses
  if (tx.token0 && tx.token1) {
    const token0Addr = normalizeAddress(tx.token0.address)
    const token1Addr = normalizeAddress(tx.token1.address)

    if (!token0Addr) errors.push('token0 missing address')
    if (!token1Addr) errors.push('token1 missing address')

    if (token0Addr && token1Addr) {
      // Check if token0 address < token1 address
      if (compareAddresses(token0Addr, token1Addr) >= 0) {
        errors.push(`token0 address (${token0Addr}) should be < token1 address (${token1Addr})`)
      }

      // Check if addresses are the same (should not happen)
      if (token0Addr === token1Addr) {
        errors.push('token0 and token1 have the same address')
      }
    }
  }

  // 3. Check quantity signs for SWAP transactions
  if (tx.type === 'SWAP') {
    const token0Qty = parseFloat(tx.token0Quantity)
    const token1Qty = parseFloat(tx.token1Quantity)

    // For SWAP: one should be positive, one should be negative
    if (token0Qty === 0 && token1Qty === 0) {
      warnings.push('Both quantities are zero')
    } else if (token0Qty > 0 && token1Qty > 0) {
      warnings.push('Both quantities are positive (expected one negative for SWAP)')
    } else if (token0Qty < 0 && token1Qty < 0) {
      warnings.push('Both quantities are negative (expected one positive for SWAP)')
    }
  }

  // 4. Check USD value
  if (tx.usdValue) {
    if (tx.usdValue.value < 0) {
      warnings.push('USD value is negative')
    }
    if (tx.usdValue.currency !== 'USD') {
      warnings.push(`USD value currency is ${tx.usdValue.currency}, expected USD`)
    }
  }

  // 5. Check timestamp
  if (
    !('timestamp' in tx) ||
    typeof tx.timestamp !== 'number' ||
    !Number.isFinite(tx.timestamp) ||
    tx.timestamp <= 0
  ) {
    warnings.push('Invalid or missing timestamp')
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  }
}

/**
 * Main validation function
 */
function validateConvertedData() {
  console.log('Reading converted data...')

  if (!fs.existsSync(CONVERTED_FILE)) {
    console.error(`Error: Converted file not found: ${CONVERTED_FILE}`)
    process.exit(1)
  }

  const rawData = fs.readFileSync(CONVERTED_FILE, 'utf-8')
  const transactions: ConvertedTransaction[] = JSON.parse(rawData)

  console.log(`Found ${transactions.length} transactions to validate\n`)

  const result: ValidationResult = {
    total: transactions.length,
    valid: 0,
    errors: [],
    warnings: [],
  }

  // Validate each transaction
  for (let i = 0; i < transactions.length; i++) {
    const tx = transactions[i]
    const validation = validateTransaction(tx, i)

    if (validation.valid) {
      result.valid++
    } else {
      result.errors.push({
        id: tx.id || `index-${i}`,
        issue: validation.errors.join('; '),
      })
    }

    if (validation.warnings.length > 0) {
      result.warnings.push({
        id: tx.id || `index-${i}`,
        issue: validation.warnings.join('; '),
      })
    }
  }

  // Print results
  console.log('='.repeat(60))
  console.log('VALIDATION RESULTS')
  console.log('='.repeat(60))
  console.log(`Total transactions: ${result.total}`)
  console.log(`Valid: ${result.valid} (${((result.valid / result.total) * 100).toFixed(1)}%)`)
  console.log(`Errors: ${result.errors.length}`)
  console.log(`Warnings: ${result.warnings.length}`)
  console.log('='.repeat(60))

  // Print errors
  if (result.errors.length > 0) {
    console.log('\n❌ ERRORS:')
    result.errors.slice(0, 10).forEach((error) => {
      console.log(`  - ${error.id}: ${error.issue}`)
    })
    if (result.errors.length > 10) {
      console.log(`  ... and ${result.errors.length - 10} more errors`)
    }
  }

  // Print warnings
  if (result.warnings.length > 0) {
    console.log('\n⚠️  WARNINGS:')
    result.warnings.slice(0, 10).forEach((warning) => {
      console.log(`  - ${warning.id}: ${warning.issue}`)
    })
    if (result.warnings.length > 10) {
      console.log(`  ... and ${result.warnings.length - 10} more warnings`)
    }
  }

  // Sample valid transactions
  const validTxs = transactions.filter((tx, i) => {
    const validation = validateTransaction(tx, i)
    return validation.valid
  })

  if (validTxs.length > 0) {
    console.log('\n✅ Sample valid transaction:')
    console.log(JSON.stringify(validTxs[0], null, 2))
  }

  // Statistics
  console.log('\n📊 STATISTICS:')
  const chains = new Set(transactions.map(tx => tx.chain))
  const types = new Set(transactions.map(tx => tx.type))
  const protocols = new Set(transactions.map(tx => tx.protocolVersion).filter(Boolean))

  console.log(`  Chains: ${Array.from(chains).join(', ')}`)
  console.log(`  Types: ${Array.from(types).join(', ')}`)
  console.log(`  Protocols: ${Array.from(protocols).join(', ')}`)

  // Check token0/token1 ordering consistency
  let correctOrdering = 0
  let incorrectOrdering = 0
  for (const tx of transactions) {
    if (tx.token0 && tx.token1) {
      const token0Addr = normalizeAddress(tx.token0.address)
      const token1Addr = normalizeAddress(tx.token1.address)
      if (token0Addr && token1Addr && compareAddresses(token0Addr, token1Addr) < 0) {
        correctOrdering++
      } else {
        incorrectOrdering++
      }
    }
  }
  console.log(`  Token ordering: ${correctOrdering} correct, ${incorrectOrdering} incorrect`)

  // Final verdict
  console.log('\n' + '='.repeat(60))
  if (result.errors.length === 0) {
    console.log('✅ VALIDATION PASSED: All transactions are valid!')
  } else {
    console.log('❌ VALIDATION FAILED: Some transactions have errors')
    process.exit(1)
  }
  console.log('='.repeat(60))
}

// Run validation
if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('validateConvertedData.ts') ||
    process.argv[1]?.endsWith('validateConvertedData.js')) {
  validateConvertedData()
}

export { validateTransaction, validateConvertedData }

