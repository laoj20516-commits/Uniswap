/**
 * Convert localTransactions.json from tokenIn/tokenOut format to token0/token1 format
 *
 * This script converts transaction data to match the GraphQL schema format:
 * - tokenIn/tokenOut -> token0/token1 (sorted by address)
 * - amountIn/amountOut -> token0Quantity/token1Quantity (with direction)
 * - from -> account
 * - amountInUSD/amountOutUSD -> usdValue
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const INPUT_FILE = path.resolve(__dirname, '../web/localTransactions.json')
const OUTPUT_FILE = path.resolve(__dirname, '../web/localTransactions.converted.json')
const BACKUP_FILE = path.resolve(__dirname, '../web/localTransactions.backup.json')

interface Token {
  __typename?: string
  id?: string
  address?: string
  chain?: string
  chainId?: number
  decimals?: number
  name?: string
  symbol?: string
  standard?: string
}

interface LocalTransaction {
  id: string
  hash: string
  chain: string
  chainId?: number
  type: string
  status?: string
  from?: string
  to?: string
  nonce?: number
  blockNumber?: number
  timestamp: number
  gasLimit?: string
  gasUsed?: string
  gasPrice?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
  tokenIn?: Token
  tokenOut?: Token
  amountIn?: string
  amountOut?: string
  amountInUSD?: {
    __typename?: string
    id?: string
    value: number
    currency?: string
  }
  amountOutUSD?: {
    __typename?: string
    id?: string
    value: number
    currency?: string
  }
  protocolVersion?: string
  pool?: {
    id?: string
    feeTier?: string
  }
}

interface ConvertedTransaction {
  id: string
  hash: string
  chain: string
  chainId?: number
  type: string
  status?: string
  account: string
  to?: string
  nonce?: number
  blockNumber?: number
  timestamp: number
  gasLimit?: string
  gasUsed?: string
  gasPrice?: string
  maxFeePerGas?: string
  maxPriorityFeePerGas?: string
  token0: Token
  token0Quantity: string
  token1: Token
  token1Quantity: string
  usdValue: {
    id?: string
    value: number
    currency: string
  }
  protocolVersion?: string
  pool?: {
    id?: string
    feeTier?: string
  }
}

/**
 * Normalize address for comparison (lowercase)
 */
function normalizeAddress(address: string | undefined | null): string {
  if (!address) return ''
  return address.toLowerCase()
}

/**
 * Compare two addresses to determine token0 and token1 order
 * Returns: -1 if a < b, 1 if a > b, 0 if equal
 */
function compareAddresses(a: string, b: string): number {
  const addrA = normalizeAddress(a)
  const addrB = normalizeAddress(b)
  if (addrA < addrB) return -1
  if (addrA > addrB) return 1
  return 0
}

/**
 * Convert a transaction from tokenIn/tokenOut format to token0/token1 format
 */
function convertTransaction(tx: LocalTransaction): ConvertedTransaction | null {
  // Validate required fields
  if (!tx.tokenIn || !tx.tokenOut) {
    console.warn(`Skipping transaction ${tx.id}: missing tokenIn or tokenOut`)
    return null
  }

  const tokenInAddr = normalizeAddress(tx.tokenIn.address || tx.tokenIn.id)
  const tokenOutAddr = normalizeAddress(tx.tokenOut.address || tx.tokenOut.id)

  if (!tokenInAddr || !tokenOutAddr) {
    console.warn(`Skipping transaction ${tx.id}: invalid token addresses`)
    return null
  }

  // Determine token0 and token1 based on address order
  const isTokenInToken0 = compareAddresses(tokenInAddr, tokenOutAddr) < 0

  const token0 = isTokenInToken0 ? tx.tokenIn : tx.tokenOut
  const token1 = isTokenInToken0 ? tx.tokenOut : tx.tokenIn

  // Map quantities based on direction
  // In Uniswap pools:
  // - Negative quantity means token leaves the pool (sold/swapped out)
  // - Positive quantity means token enters the pool (bought/swapped in)
  //
  // For SWAP transactions:
  // - tokenIn leaves the pool (negative)
  // - tokenOut enters the pool (positive)
  let token0Quantity: string
  let token1Quantity: string

  const amountIn = parseFloat(tx.amountIn || '0')
  const amountOut = parseFloat(tx.amountOut || '0')

  if (isTokenInToken0) {
    // tokenIn is token0, tokenOut is token1
    // token0 leaves pool (negative), token1 enters pool (positive)
    token0Quantity = amountIn !== 0 ? (-amountIn).toString() : '0'
    token1Quantity = amountOut !== 0 ? amountOut.toString() : '0'
  } else {
    // tokenIn is token1, tokenOut is token0
    // token0 enters pool (positive), token1 leaves pool (negative)
    token0Quantity = amountOut !== 0 ? amountOut.toString() : '0'
    token1Quantity = amountIn !== 0 ? (-amountIn).toString() : '0'
  }

  // Calculate USD value (use the larger of amountInUSD or amountOutUSD, or sum them)
  let usdValue = 0
  if (tx.amountInUSD?.value !== undefined) {
    usdValue = Math.max(usdValue, tx.amountInUSD.value)
  }
  if (tx.amountOutUSD?.value !== undefined) {
    usdValue = Math.max(usdValue, tx.amountOutUSD.value)
  }
  // If both exist, we could also sum them: usdValue = (tx.amountInUSD?.value || 0) + (tx.amountOutUSD?.value || 0)

  // Build converted transaction
  const converted: ConvertedTransaction = {
    id: tx.id,
    hash: tx.hash,
    chain: tx.chain,
    chainId: tx.chainId,
    type: tx.type,
    status: tx.status,
    account: tx.from || '',
    to: tx.to,
    nonce: tx.nonce,
    blockNumber: tx.blockNumber,
    timestamp: tx.timestamp,
    gasLimit: tx.gasLimit,
    gasUsed: tx.gasUsed,
    gasPrice: tx.gasPrice,
    maxFeePerGas: tx.maxFeePerGas,
    maxPriorityFeePerGas: tx.maxPriorityFeePerGas,
    token0: {
      ...token0,
      // Ensure address is normalized
      address: normalizeAddress(token0.address || token0.id) || token0.address,
    },
    token0Quantity,
    token1: {
      ...token1,
      // Ensure address is normalized
      address: normalizeAddress(token1.address || token1.id) || token1.address,
    },
    token1Quantity,
    usdValue: {
      id: tx.amountInUSD?.id || tx.amountOutUSD?.id || `${tx.id}_usdValue`,
      value: usdValue,
      currency: 'USD',
    },
    protocolVersion: tx.protocolVersion,
    pool: tx.pool,
  }

  return converted
}

/**
 * Main conversion function
 */
function convertLocalTransactions() {
  console.log('Reading localTransactions.json...')

  if (!fs.existsSync(INPUT_FILE)) {
    console.error(`Error: Input file not found: ${INPUT_FILE}`)
    process.exit(1)
  }

  const rawData = fs.readFileSync(INPUT_FILE, 'utf-8')
  const transactions: LocalTransaction[] = JSON.parse(rawData)

  console.log(`Found ${transactions.length} transactions to convert`)

  // Create backup
  console.log('Creating backup...')
  fs.writeFileSync(BACKUP_FILE, rawData, 'utf-8')
  console.log(`Backup created: ${BACKUP_FILE}`)

  // Convert transactions
  console.log('Converting transactions...')
  const converted: ConvertedTransaction[] = []
  let skipped = 0

  for (const tx of transactions) {
    const convertedTx = convertTransaction(tx)
    if (convertedTx) {
      converted.push(convertedTx)
    } else {
      skipped++
    }
  }

  console.log(`Converted ${converted.length} transactions`)
  if (skipped > 0) {
    console.warn(`Skipped ${skipped} invalid transactions`)
  }

  // Write converted data
  console.log(`Writing converted data to ${OUTPUT_FILE}...`)
  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(converted, null, 2), 'utf-8')
  console.log('Conversion complete!')

  // Show sample conversion
  if (converted.length > 0) {
    console.log('\nSample conversion:')
    console.log('Original (first transaction):')
    console.log(JSON.stringify(transactions[0], null, 2))
    console.log('\nConverted:')
    console.log(JSON.stringify(converted[0], null, 2))
  }

  console.log(`\nNext steps:`)
  console.log(`1. Review the converted file: ${OUTPUT_FILE}`)
  console.log(`2. If satisfied, replace the original:`)
  console.log(`   cp ${OUTPUT_FILE} ${INPUT_FILE}`)
  console.log(`3. Or manually merge the changes`)
}

// Run conversion
// Check if this is the main module
const isMainModule = import.meta.url === `file://${process.argv[1]}` ||
                     process.argv[1]?.endsWith('convertLocalTransactions.ts') ||
                     process.argv[1]?.endsWith('convertLocalTransactions.js')

if (isMainModule) {
  convertLocalTransactions()
}

export { convertTransaction, convertLocalTransactions }

