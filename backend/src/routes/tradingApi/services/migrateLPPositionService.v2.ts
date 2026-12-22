/**
 * Migrate LP Position Service - V2→V3
 *
 * Uses Uniswap V3Migrator to burn V2 LP and mint V3 position.
 * @see https://docs.uniswap.org/contracts/v3/reference/periphery/V3Migrator
 */

import { Contract } from '@ethersproject/contracts'
import type { MigrateLPPositionRequest, MigrateLPPositionResponse, TransactionRequest } from '../../../types/tradingApi.js'
import { generateRequestId } from '../../../services/hash-helpers.js'
import { deadlineFromNowUnixSec } from '../../../services/time-helpers/index.js'
import { DEFAULT_LP_DEADLINE_MINUTES } from '../../../constants/transactions.js'
import { LPNotImplementedError } from './lpService.js'
import { getV3MigratorAddress } from '../config/lpServiceConfig.js'
import { getWrappedNativeAddressByChainIdSync, NATIVE_ADDRESS_FOR_TRADING_API } from '../../../constants/chainAddresses.js'

/** V3Migrator migrate(MigrateParams) ABI */
const V3_MIGRATOR_ABI = [
  'function migrate((address pair, uint256 liquidityToMigrate, uint8 percentageToMigrate, address token0, address token1, uint24 fee, int24 tickLower, int24 tickUpper, uint256 amount0Min, uint256 amount1Min, address recipient, uint256 deadline, bool refundAsETH)) external',
]

function getInputPositionPair(inputPosition: unknown): string | null {
  if (!inputPosition || typeof inputPosition !== 'object') {return null}
  const p = inputPosition as Record<string, unknown>
  const pair = p.pair ?? p.pairAddress ?? p.address
  return typeof pair === 'string' ? pair : null
}

function getOutputPool(outputPosition: unknown): { token0: string; token1: string; fee?: number } | null {
  if (!outputPosition || typeof outputPosition !== 'object') {return null}
  const p = outputPosition as Record<string, unknown>
  const pool = p.pool ?? p
  if (!pool || typeof pool !== 'object') {return null}
  const po = pool as Record<string, unknown>
  const t0 = po.token0 ?? po.tokenA
  const t1 = po.token1 ?? po.tokenB
  if (typeof t0 !== 'string' || typeof t1 !== 'string') {return null}
  return {
    token0: t0,
    token1: t1,
    fee: typeof po.fee === 'number' ? po.fee : undefined,
  }
}

function getTickRange(outputPosition: unknown): { tickLower: number; tickUpper: number } {
  const def = { tickLower: 0, tickUpper: 0 }
  if (!outputPosition || typeof outputPosition !== 'object') {return def}
  const p = outputPosition as Record<string, unknown>
  const tickLower = p.tickLower ?? p.tickLower
  const tickUpper = p.tickUpper ?? p.tickUpper
  return {
    tickLower: typeof tickLower === 'number' ? tickLower : def.tickLower,
    tickUpper: typeof tickUpper === 'number' ? tickUpper : def.tickUpper,
  }
}

function getLiquidityToMigrate(req: MigrateLPPositionRequest): string {
  const lip = req.inputPositionLiquidity ?? req.inputPoolLiquidity ?? req.inputPosition
  if (lip != null) {
    if (typeof lip === 'string' && lip !== '0') {return String(BigInt(lip))}
    if (typeof lip === 'object' && 'amount' in (lip as object)) {
      const a = (lip as { amount?: string }).amount
      if (a && a !== '0') {return String(BigInt(a))}
    }
  }
  return '0'
}

export async function migrateLPPositionV2ToV3(
  request: MigrateLPPositionRequest
): Promise<MigrateLPPositionResponse> {
  if (request.chainId === undefined || request.chainId === null) {
    throw new LPNotImplementedError('INVALID_REQUEST', 'chainId is required (same as frontend request body)')
  }
  const chainId = Number(request.chainId)
  const migratorAddress = getV3MigratorAddress(chainId)
  if (!migratorAddress) {
    throw new LPNotImplementedError(
      'CHAIN_NOT_SUPPORTED',
      `V2→V3 migration not supported for chainId ${chainId}`
    )
  }

  const pair = getInputPositionPair(request.inputPosition)
  if (!pair) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'inputPosition.pair (V2 pair address) is required for V2→V3 migration'
    )
  }

  const outputPool = getOutputPool(request.outputPosition)
  if (!outputPool) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'outputPosition.pool with token0, token1 is required'
    )
  }

  const liquidityToMigrate = getLiquidityToMigrate(request)
  if (!liquidityToMigrate || BigInt(liquidityToMigrate) === 0n) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'inputPositionLiquidity or inputPoolLiquidity (V2 LP amount) is required'
    )
  }

  const { tickLower, tickUpper } = getTickRange(request.outputPosition)
  if (tickLower >= tickUpper) {
    throw new LPNotImplementedError(
      'INVALID_REQUEST',
      'tickLower must be less than tickUpper'
    )
  }

  const expected0 = request.expectedTokenOwed0RawAmount ? String(request.expectedTokenOwed0RawAmount) : '0'
  const expected1 = request.expectedTokenOwed1RawAmount ? String(request.expectedTokenOwed1RawAmount) : '0'

  const slippageBps = request.slippageTolerance != null
    ? Math.round(request.slippageTolerance * 100)
    : 50
  const mult = BigInt(10000 - slippageBps)
  const amount0Min = expected0 === '0' ? '0' : String((BigInt(expected0) * mult) / 10000n)
  const amount1Min = expected1 === '0' ? '0' : String((BigInt(expected1) * mult) / 10000n)

  const deadline =
    request.deadline != null
      ? request.deadline
      : deadlineFromNowUnixSec(DEFAULT_LP_DEADLINE_MINUTES)
  const recipient = request.walletAddress ?? NATIVE_ADDRESS_FOR_TRADING_API

  const weth = getWrappedNativeAddressByChainIdSync(chainId).toLowerCase()
  const t0 = outputPool.token0.toLowerCase()
  const t1 = outputPool.token1.toLowerCase()
  const refundAsETH = t0 === weth || t1 === weth

  const fee = outputPool.fee ?? 3000
  const fee24 = fee <= 0xffffff ? fee : 3000

  const params = {
    pair,
    liquidityToMigrate,
    percentageToMigrate: 100,
    token0: outputPool.token0,
    token1: outputPool.token1,
    fee: fee24,
    tickLower,
    tickUpper,
    amount0Min,
    amount1Min,
    recipient,
    deadline,
    refundAsETH,
  }

  const iface = new Contract(migratorAddress, V3_MIGRATOR_ABI).interface
  const data = iface.encodeFunctionData('migrate', [params])

  const migrateTx: TransactionRequest = {
    from: recipient,
    to: migratorAddress,
    data,
    value: '0x0',
    chainId,
  }

  return {
    requestId: generateRequestId(),
    migrate: migrateTx,
  }
}
