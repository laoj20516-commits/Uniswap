/**
 * Test if cleanup function can process converted data correctly
 */

import { cleanTransactionData } from '../graphql/utils/cleanup.js'
import { Chain } from '../types/chain.js'
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const CONVERTED_FILE = path.resolve(__dirname, '../web/localTransactions.converted.json')

function testCleanupWithConvertedData() {
  console.log('Testing cleanup function with converted data...\n')

  if (!fs.existsSync(CONVERTED_FILE)) {
    console.error(`Error: Converted file not found: ${CONVERTED_FILE}`)
    process.exit(1)
  }

  const rawData = fs.readFileSync(CONVERTED_FILE, 'utf-8')
  const transactions: any[] = JSON.parse(rawData)

  console.log(`Testing with ${transactions.length} transactions\n`)

  let successCount = 0
  let failureCount = 0
  const failures: Array<{ id: string; error: string }> = []

  for (const tx of transactions) {
    try {
      const chain = tx.chain as Chain
      const cleaned = cleanTransactionData(tx, chain as Chain)

      if (cleaned === null) {
        failureCount++
        failures.push({
          id: tx.id,
          error: 'cleanTransactionData returned null',
        })
      } else {
        // Verify cleaned data has required fields
        if (!cleaned.token0 || !cleaned.token1 || !cleaned.account) {
          failureCount++
          failures.push({
            id: tx.id,
            error: 'Missing required fields in cleaned data',
          })
        } else {
          successCount++
        }
      }
    } catch (error: any) {
      failureCount++
      failures.push({
        id: tx.id,
        error: error.message || String(error),
      })
    }
  }

  console.log('='.repeat(60))
  console.log('CLEANUP FUNCTION TEST RESULTS')
  console.log('='.repeat(60))
  console.log(`Total transactions: ${transactions.length}`)
  console.log(`✅ Successfully cleaned: ${successCount} (${((successCount / transactions.length) * 100).toFixed(1)}%)`)
  console.log(`❌ Failed: ${failureCount} (${((failureCount / transactions.length) * 100).toFixed(1)}%)`)
  console.log('='.repeat(60))

  if (failures.length > 0) {
    console.log('\n❌ FAILURES:')
    failures.slice(0, 10).forEach((failure) => {
      console.log(`  - ${failure.id}: ${failure.error}`)
    })
    if (failures.length > 10) {
      console.log(`  ... and ${failures.length - 10} more failures`)
    }
  }

  // Test with a sample transaction
  if (transactions.length > 0) {
    const sampleTx = transactions[0]
    const chain = sampleTx.chain as Chain
    const cleaned = cleanTransactionData(sampleTx, chain as Chain)

    if (cleaned) {
      console.log('\n✅ Sample cleaned transaction:')
      console.log(JSON.stringify(cleaned, null, 2))
    }
  }

  // Final verdict
  console.log('\n' + '='.repeat(60))
  if (failureCount === 0) {
    console.log('✅ ALL TESTS PASSED: Cleanup function works correctly with converted data!')
  } else {
    console.log('❌ SOME TESTS FAILED: Cleanup function has issues with some transactions')
    process.exit(1)
  }
  console.log('='.repeat(60))
}

if (import.meta.url === `file://${process.argv[1]}` ||
    process.argv[1]?.endsWith('testCleanupWithConvertedData.ts') ||
    process.argv[1]?.endsWith('testCleanupWithConvertedData.js')) {
  testCleanupWithConvertedData()
}

export { testCleanupWithConvertedData }

