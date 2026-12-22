/**
 * V4 PositionManager on-chain ownership + position metadata.
 *
 * Official UI ListPositions/GetPosition come from the PoolsService index; when the
 * local/subgraph index has not indexed an Anvil (or brand-new) mint, read the same
 * contracts the Trading API already uses: PositionManager + StateView.
 *
 * Enumerate: V4 PM is ERC-721 but not Enumerable — `nextTokenId` + `ownerOf` walk
 * (same algorithm as Playwright `readLatestOwnedV4TokenId`).
 */

import { Contract } from '@ethersproject/contracts'
import { Interface } from '@ethersproject/abi'
import { Ether, Token as SdkToken } from '@laotl5342/sdk-core'
import type { Currency } from '@laotl5342/sdk-core'
import { Pool as V4Pool, Position as V4SdkPosition } from '@uniswap/v4-sdk'
import { Position, ProtocolVersion } from '@uniswap/client-pools/dist/pools/v1/types_pb.js'
import { getV4PositionManagerAddresses } from '../routes/tradingApi/config/lpServiceConfig.js'
import { NATIVE_ADDRESS_FOR_TRADING_API } from '../constants/chainAddresses.js'
import { getLogger } from '../utils/logger.js'
import { withAnvilE2eLocalRpcGate } from '../utils/anvilE2eLocalRpcGate.js'
import { isLocalAnvilForkExclusiveQuoteMode } from '../services/config/quoteDataSourceConfig.js'
import { withRpcOperationTimeout } from '../utils/rpcOperationTimeout.js'
import { getRpcProviderByChainId } from '../utils/rpc.js'
import { resolveTokenDisplayInfo } from '../graphql/services/tokenDisplayResolver.js'
import { buildV4PositionProto } from '../graphql/services/positionProtoBuilders.js'
import { getTokenInfo } from './quoteService.blockchain.js'
import { computeV4PoolIdFromPoolKey } from './v4PoolKeyUtils.js'
import { fetchV4PoolStateFromStateView } from './v4PoolStateViewService.js'

const POSITION_MANAGER_ABI = [
  'function balanceOf(address owner) view returns (uint256)',
  'function ownerOf(uint256 tokenId) view returns (address)',
  'function nextTokenId() view returns (uint256)',
  'function getPositionLiquidity(uint256 tokenId) view returns (uint128 liquidity)',
  'function getPoolAndPositionInfo(uint256 tokenId) view returns (tuple(address currency0, address currency1, uint24 fee, int24 tickSpacing, address hooks) poolKey, uint256 info)',
] as const

/** Canonical Multicall3 — same contract Universal Router / periphery stacks rely on for eth_call batching. */
const MULTICALL3_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11'
const MULTICALL3_ABI = [
  'function aggregate3(tuple(address target, bool allowFailure, bytes callData)[] calls) payable returns (tuple(bool success, bytes returnData)[] returnData)',
] as const

const PM_INTERFACE = new Interface([...POSITION_MANAGER_ABI])

/** Per-op SLA aligned with approval / Anvil E2E RPC ceilings (2–3s). */
const RPC_TIMEOUT_MS = 3_000
/** Anvil E2E: gate + fork load can exceed 3s — avoid false empty GetPosition. */
const ANVIL_E2E_RPC_TIMEOUT_MS = 12_000

function resolveV4PositionManagerRpcTimeoutMs(): number {
  return isLocalAnvilForkExclusiveQuoteMode() ? ANVIL_E2E_RPC_TIMEOUT_MS : RPC_TIMEOUT_MS
}

function normalizeOwnerHintForV4Lookup(ownerHint?: string): string | undefined {
  const trimmed = ownerHint?.trim()
  if (!trimmed) {
    return undefined
  }
  if (trimmed.toLowerCase() === '0x0000000000000000000000000000000000000000') {
    return undefined
  }
  return trimmed
}
/** Cap reverse scan from nextTokenId (fresh mints sit near the tip). */
const DEFAULT_MAX_SCAN = 256
/** Multicall3 ownerOf chunk size — keeps a single eth_call under gas/size limits. */
const OWNER_OF_MULTICALL_CHUNK = 64

export function decodeV4PositionInfoTicks(info: bigint): { tickLower: number; tickUpper: number } {
  const tickLowerRaw = (info >> 8n) & 0xffffffn
  const tickUpperRaw = (info >> 32n) & 0xffffffn
  const tickLower =
    tickLowerRaw >= 0x800000n ? Number(tickLowerRaw - 0x1000000n) : Number(tickLowerRaw)
  const tickUpper =
    tickUpperRaw >= 0x800000n ? Number(tickUpperRaw - 0x1000000n) : Number(tickUpperRaw)
  return { tickLower, tickUpper }
}

type V4PoolKeyFields = {
  currency0: string
  currency1: string
  fee: number
  tickSpacing: number
  hooks: string
}

/**
 * ethers `Contract` ABI call returns loosely typed Result — normalize tuple or named shape.
 * Shape matches PositionManager.getPoolAndPositionInfo(tokenId) → (PoolKey, uint256 info).
 */
function parsePoolAndPositionInfoResult(result: unknown): { poolKey: V4PoolKeyFields; info: bigint } | null {
  if (result == null || typeof result !== 'object') {
    return null
  }
  const row = result as Record<string | number, unknown>
  const poolKeyRaw = row.poolKey ?? row[0]
  const infoRaw = row.info ?? row[1]
  if (poolKeyRaw == null || infoRaw == null || typeof poolKeyRaw !== 'object') {
    return null
  }
  const key = poolKeyRaw as Record<string | number, unknown>
  const currency0 = key.currency0 ?? key[0]
  const currency1 = key.currency1 ?? key[1]
  const fee = key.fee ?? key[2]
  const tickSpacing = key.tickSpacing ?? key[3]
  const hooks = key.hooks ?? key[4]
  if (currency0 == null || currency1 == null || fee == null || tickSpacing == null || hooks == null) {
    return null
  }
  return {
    poolKey: {
      currency0: String(currency0),
      currency1: String(currency1),
      fee: Number(fee),
      tickSpacing: Number(tickSpacing),
      hooks: String(hooks),
    },
    info: toBigInt(infoRaw),
  }
}

function toBigInt(value: unknown): bigint {
  if (typeof value === 'bigint') {
    return value
  }
  if (typeof value === 'object' && value !== null && 'toString' in value) {
    return BigInt(String((value as { toString: () => string }).toString()))
  }
  return BigInt(String(value))
}

function normalizeCurrencyAddress(address: string): string {
  const trimmed = address?.trim().toLowerCase() ?? ''
  if (!trimmed || trimmed === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
  }
  return trimmed
}

function isNativeCurrencyAddress(address: string): boolean {
  return normalizeCurrencyAddress(address) === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()
}

async function resolveTokenMeta(
  chainId: number,
  address: string,
): Promise<{ decimals: number; symbol: string; name: string; isNative: boolean }> {
  const normalized = normalizeCurrencyAddress(address)
  if (isNativeCurrencyAddress(normalized)) {
    const display = resolveTokenDisplayInfo(normalized, 'ETH', 'Ether', chainId)
    return {
      decimals: 18,
      symbol: display.symbol || 'ETH',
      name: display.name || 'Ether',
      isNative: true,
    }
  }
  try {
    const info = await getTokenInfo(normalized, chainId)
    const display = resolveTokenDisplayInfo(normalized, info.symbol, info.name, chainId)
    return {
      decimals: Number.isFinite(info.decimals) && info.decimals > 0 ? info.decimals : 18,
      symbol: display.symbol || info.symbol || '',
      name: display.name || info.name || '',
      isNative: false,
    }
  } catch {
    const display = resolveTokenDisplayInfo(normalized, null, null, chainId)
    return {
      decimals: 18,
      symbol: display.symbol,
      name: display.name,
      isNative: false,
    }
  }
}

function toSdkCurrency(
  chainId: number,
  address: string,
  meta: { decimals: number; symbol: string; name: string; isNative: boolean },
): Currency {
  if (meta.isNative || isNativeCurrencyAddress(address)) {
    return Ether.onChain(chainId)
  }
  return new SdkToken(chainId, address, meta.decimals, meta.symbol, meta.name)
}

function computePositionTokenAmounts(params: {
  chainId: number
  currency0: string
  currency1: string
  meta0: { decimals: number; symbol: string; name: string; isNative: boolean }
  meta1: { decimals: number; symbol: string; name: string; isNative: boolean }
  fee: number
  tickSpacing: number
  hooks: string
  sqrtPriceX96: string
  poolLiquidity: string
  tick: number
  positionLiquidity: string
  tickLower: number
  tickUpper: number
}): { amount0: string; amount1: string } {
  try {
    const token0 = toSdkCurrency(params.chainId, params.currency0, params.meta0)
    const token1 = toSdkCurrency(params.chainId, params.currency1, params.meta1)
    const pool = new V4Pool(
      token0,
      token1,
      params.fee,
      params.tickSpacing,
      params.hooks,
      params.sqrtPriceX96,
      params.poolLiquidity,
      params.tick,
    )
    const sdkPosition = new V4SdkPosition({
      pool,
      liquidity: params.positionLiquidity,
      tickLower: params.tickLower,
      tickUpper: params.tickUpper,
    })
    return {
      amount0: sdkPosition.amount0.quotient.toString(),
      amount1: sdkPosition.amount1.quotient.toString(),
    }
  } catch (error) {
    getLogger().debug('computePositionTokenAmounts failed', {
      error: error instanceof Error ? error.message : String(error),
    })
    return { amount0: '0', amount1: '0' }
  }
}

async function listOwnedV4TokenIds(
  chainId: number,
  owner: string,
  pmAddress: string,
  maxScan = DEFAULT_MAX_SCAN,
): Promise<string[]> {
  const provider = getRpcProviderByChainId(chainId)
  if (!provider) {
    return []
  }

  return withAnvilE2eLocalRpcGate(async () => {
    const pm = new Contract(pmAddress, [...POSITION_MANAGER_ABI], provider)
    const multicall = new Contract(MULTICALL3_ADDRESS, [...MULTICALL3_ABI], provider)

    const headerCalls = [
      {
        target: pmAddress,
        allowFailure: false,
        callData: PM_INTERFACE.encodeFunctionData('balanceOf', [owner]),
      },
      {
        target: pmAddress,
        allowFailure: false,
        callData: PM_INTERFACE.encodeFunctionData('nextTokenId', []),
      },
    ]
    const headerRaw = await withRpcOperationTimeout(
      multicall.aggregate3(headerCalls),
      RPC_TIMEOUT_MS,
      'V4 PM Multicall3 balanceOf+nextTokenId',
    )
    const headerRows = Array.isArray(headerRaw) ? headerRaw : []
    if (headerRows.length < 2) {
      return []
    }
    const balanceDecoded = PM_INTERFACE.decodeFunctionResult('balanceOf', headerRows[0].returnData ?? headerRows[0][1])
    const nextDecoded = PM_INTERFACE.decodeFunctionResult('nextTokenId', headerRows[1].returnData ?? headerRows[1][1])
    const balance = toBigInt(balanceDecoded[0])
    if (balance <= 0n) {
      return []
    }
    const nextTokenId = toBigInt(nextDecoded[0])
    const ownerLower = owner.toLowerCase()
    const found: string[] = []
    const scanLimit = BigInt(Math.max(1, maxScan))

    const candidateIds: bigint[] = []
    for (let offset = 1n; offset <= scanLimit && nextTokenId > offset; offset++) {
      candidateIds.push(nextTokenId - offset)
    }

    for (let i = 0; i < candidateIds.length && BigInt(found.length) < balance; i += OWNER_OF_MULTICALL_CHUNK) {
      const chunk = candidateIds.slice(i, i + OWNER_OF_MULTICALL_CHUNK)
      const calls = chunk.map((tokenId) => ({
        target: pmAddress,
        allowFailure: true,
        callData: PM_INTERFACE.encodeFunctionData('ownerOf', [tokenId]),
      }))
      let rows: Array<{ success?: boolean; returnData?: string } | unknown[]>
      try {
        const raw = await withRpcOperationTimeout(
          multicall.aggregate3(calls),
          RPC_TIMEOUT_MS,
          'V4 PM Multicall3 ownerOf chunk',
        )
        rows = Array.isArray(raw) ? raw : []
      } catch {
        // Fall back to sequential ownerOf for this chunk only
        for (const tokenId of chunk) {
          if (BigInt(found.length) >= balance) {
            break
          }
          try {
            const tokenOwner = String(
              await withRpcOperationTimeout(pm.ownerOf(tokenId), RPC_TIMEOUT_MS, 'V4 PM ownerOf'),
            ).toLowerCase()
            if (tokenOwner === ownerLower) {
              found.push(tokenId.toString())
            }
          } catch {
            // burned / never minted
          }
        }
        continue
      }

      for (let j = 0; j < chunk.length; j++) {
        const row = rows[j] as { success?: boolean; returnData?: string } & Record<number, unknown>
        const success = row?.success ?? row?.[0]
        const returnData = (row?.returnData ?? row?.[1]) as string | undefined
        if (!success || !returnData || returnData === '0x') {
          continue
        }
        try {
          const decoded = PM_INTERFACE.decodeFunctionResult('ownerOf', returnData)
          if (String(decoded[0]).toLowerCase() === ownerLower) {
            found.push(chunk[j]!.toString())
            if (BigInt(found.length) >= balance) {
              break
            }
          }
        } catch {
          // ignore decode failures
        }
      }
    }

    return found
  })
}

/** Parallel eth_calls still sequentialized by Anvil gate when exclusive — keep under gate for batching local fan-in. */
async function readPositionLiquidityAndPoolInfo(
  pm: Contract,
  tokenId: string,
): Promise<{ poolAndInfo: { poolKey: V4PoolKeyFields; info: bigint } | null; liquidity: string }> {
  const rpcTimeoutMs = resolveV4PositionManagerRpcTimeoutMs()
  const [poolRaw, liquidityRaw] = await Promise.all([
    withRpcOperationTimeout(
      pm.getPoolAndPositionInfo(tokenId),
      rpcTimeoutMs,
      'V4 PM getPoolAndPositionInfo',
    ),
    withRpcOperationTimeout(
      pm.getPositionLiquidity(tokenId),
      rpcTimeoutMs,
      'V4 PM getPositionLiquidity',
    ),
  ])
  return {
    poolAndInfo: parsePoolAndPositionInfoResult(poolRaw),
    liquidity: toBigInt(liquidityRaw).toString(),
  }
}

export async function fetchV4PositionFromPositionManager(
  chainId: number,
  tokenId: string,
  ownerHint?: string,
): Promise<Position | null> {
  const provider = getRpcProviderByChainId(chainId)
  if (!provider) {
    return null
  }

  for (const pmAddress of getV4PositionManagerAddresses(chainId)) {
    const position = await fetchV4PositionFromSinglePositionManager({
      chainId,
      tokenId,
      ownerHint,
      pmAddress,
      provider,
    })
    if (position) {
      return position
    }
  }
  return null
}

async function fetchV4PositionFromSinglePositionManager({
  chainId,
  tokenId,
  ownerHint,
  pmAddress,
  provider,
}: {
  chainId: number
  tokenId: string
  ownerHint?: string
  pmAddress: string
  provider: NonNullable<ReturnType<typeof getRpcProviderByChainId>>
}): Promise<Position | null> {

  try {
    return await withAnvilE2eLocalRpcGate(async () => {
      const pm = new Contract(pmAddress, [...POSITION_MANAGER_ABI], provider)
      const rpcTimeoutMs = resolveV4PositionManagerRpcTimeoutMs()
      const ownerOnChain = String(
        await withRpcOperationTimeout(pm.ownerOf(tokenId), rpcTimeoutMs, 'V4 PM ownerOf'),
      )
      const ownerHintNormalized = normalizeOwnerHintForV4Lookup(ownerHint)
      const owner = (ownerHintNormalized && ownerHintNormalized.length > 0 ? ownerHintNormalized : ownerOnChain).toLowerCase()
      if (ownerHintNormalized && ownerHintNormalized.toLowerCase() !== ownerOnChain.toLowerCase()) {
        getLogger().debug('fetchV4PositionFromPositionManager: owner mismatch', {
          chainId,
          tokenId,
          ownerHint,
          ownerOnChain,
        })
        return null
      }

      const { poolAndInfo, liquidity } = await readPositionLiquidityAndPoolInfo(pm, tokenId)
      if (!poolAndInfo) {
        getLogger().debug('fetchV4PositionFromPositionManager: invalid getPoolAndPositionInfo result', {
          chainId,
          tokenId,
        })
        return null
      }
      const { poolKey, info } = poolAndInfo
      const { tickLower, tickUpper } = decodeV4PositionInfoTicks(info)

      const currency0 = normalizeCurrencyAddress(poolKey.currency0)
      const currency1 = normalizeCurrencyAddress(poolKey.currency1)
      const fee = poolKey.fee
      const tickSpacing = poolKey.tickSpacing
      const hooks = normalizeCurrencyAddress(poolKey.hooks)

      const poolId = computeV4PoolIdFromPoolKey({
        currency0,
        currency1,
        fee,
        tickSpacing,
        hooks,
      })
      const state = await fetchV4PoolStateFromStateView(chainId, poolId)
      const [meta0, meta1] = await Promise.all([
        resolveTokenMeta(chainId, currency0),
        resolveTokenMeta(chainId, currency1),
      ])

      const amounts =
        state != null
          ? computePositionTokenAmounts({
              chainId,
              currency0,
              currency1,
              meta0,
              meta1,
              fee,
              tickSpacing,
              hooks,
              sqrtPriceX96: state.slot0.sqrtPriceX96,
              poolLiquidity: state.liquidity,
              tick: state.slot0.tick,
              positionLiquidity: liquidity,
              tickLower,
              tickUpper,
            })
          : { amount0: '0', amount1: '0' }

      return buildV4PositionProto({
        chainId,
        owner,
        tokenId: String(tokenId),
        tickLower: String(tickLower),
        tickUpper: String(tickUpper),
        liquidity,
        feeTier: String(fee),
        tickSpacing: String(tickSpacing),
        poolId,
        currentTick: state ? String(state.slot0.tick) : '',
        currentPrice: state?.slot0.sqrtPriceX96 ?? '0',
        currentLiquidity: state?.liquidity ?? '0',
        amount0: amounts.amount0,
        amount1: amounts.amount1,
        token0: {
          id: currency0,
          symbol: meta0.symbol,
          name: meta0.name,
          decimals: meta0.decimals,
          isNative: meta0.isNative,
        },
        token1: {
          id: currency1,
          symbol: meta1.symbol,
          name: meta1.name,
          decimals: meta1.decimals,
          isNative: meta1.isNative,
        },
        hooksAddress: hooks,
      })
    })
  } catch (error) {
    getLogger().debug('fetchV4PositionFromPositionManager failed', {
      chainId,
      tokenId,
      error: error instanceof Error ? error.message : String(error),
    })
    return null
  }
}

/**
 * List V4 NFT positions owned by `owner` on each chain (PositionManager + StateView).
 */
export async function fetchV4PositionsFromPositionManager(params: {
  owner: string
  chainIds: number[]
  protocolVersions: ProtocolVersion[]
  pageSize: number
  pageToken?: string
}): Promise<Position[]> {
  const owner = params.owner.trim()
  if (!owner) {
    return []
  }

  const wantsV4 =
    params.protocolVersions.length === 0 ||
    params.protocolVersions.includes(ProtocolVersion.V4) ||
    params.protocolVersions.includes(ProtocolVersion.UNSPECIFIED)
  if (!wantsV4) {
    return []
  }

  let skip = 0
  if (params.pageToken) {
    const match = params.pageToken.match(/page_(\d+)_(\d+)/)
    if (match) {
      skip = parseInt(match[2], 10)
    }
  }

  const chains = params.chainIds.length > 0 ? params.chainIds : [1]
  const collected: Position[] = []

  for (const chainId of chains) {
    const managers = getV4PositionManagerAddresses(chainId)
    if (managers.length === 0) {
      continue
    }
    try {
      for (const pmAddress of managers) {
        const tokenIds = await listOwnedV4TokenIds(chainId, owner, pmAddress)
        for (const tokenId of tokenIds) {
          const position = await fetchV4PositionFromPositionManager(chainId, tokenId, owner)
          if (position) {
            collected.push(position)
          }
        }
      }
    } catch (error) {
      getLogger().debug('fetchV4PositionsFromPositionManager chain failed', {
        chainId,
        owner,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  return collected.slice(skip, skip + params.pageSize)
}

/** @internal exported for unit tests */
export const __testOnly = {
  decodeV4PositionInfoTicks,
  listOwnedV4TokenIds,
}
