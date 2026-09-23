/**
 * On-chain ERC-20 balance fallback for empty synthesized Portfolio shells.
 *
 * Upstream Data API indexes ERC-20 holdings; local closed-loop has no indexer, so we
 * approximate discovery with a curated Multicall3.balanceOf set from ERC20_ADDRESSES
 * (stables + wrapped native + commons — same spirit as Anvil connect warmup).
 *
 * Only used when Query.portfolios sets allowOnChainNativeBalanceFallback on empty shells.
 * Local JSON with empty tokenBalances remains authoritative (no RPC).
 */

import { Interface } from '@ethersproject/abi'
import { isAddress } from '@ethersproject/address'
import { BigNumber } from '@ethersproject/bignumber'
import { Contract } from '@ethersproject/contracts'
import {
  DEFAULT_NATIVE_ADDRESS,
  ERC20_ADDRESSES,
  NATIVE_ADDRESS_FOR_TRADING_API,
  NATIVE_CHAIN_ID,
} from '../../constants/chainAddresses.js'
import type { Chain } from '../../types/chain.js'
import { Chain as ChainEnum } from '../../types/chain.js'
import type { PortfolioTokenBalance } from '../../types/dataSource.types.js'
import { Currency as CurrencyEnum, GraphQLTypename, TokenStandard } from '../../types/graphql.js'
import { shouldProbeRpcInLocalAnvilExclusiveMode } from '../../utils/localAnvilExclusiveRpc.js'
import { getLogger } from '../../utils/logger.js'
import { raceAgainstDeadline } from '../../utils/rpcOperationTimeout.js'
import { getPriceInUsdFromChainAndAddress } from '../services/currencyService.js'
import { getLocalTokenForLookup } from '../services/localDataService.js'
import { getTokenProjectData } from '../services/tokenProjectService.js'
import { AddressValidator } from '../utils/validation.js'

const MULTICALL3_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11'
const MULTICALL3_ABI = [
  'function aggregate3(tuple(address target, bool allowFailure, bytes callData)[] calls) payable returns (tuple(bool success, bytes returnData)[] returnData)',
] as const
const ERC20_BALANCE_IFACE = new Interface([
  'function balanceOf(address owner) view returns (uint256)',
])

/** Cap probes per chain — ERC20_ADDRESSES is already small; hard cap guards future growth. */
const MAX_ERC20_PROBES_PER_CHAIN = 12

/** Same gate as PortfolioResolver native fallback (exclusive Anvil → loopback only). */
function shouldProbeOnChainErc20Balance(chainId: number): boolean {
  return shouldProbeRpcInLocalAnvilExclusiveMode(chainId)
}

export type Erc20ProbeCandidate = { symbol: string; address: string }

function isNativePlaceholderAddress(address: string, chain: Chain): boolean {
  const lower = address.trim().toLowerCase()
  if (!lower) {
    return true
  }
  if (lower === NATIVE_CHAIN_ID.toLowerCase()) {
    return true
  }
  if (lower === DEFAULT_NATIVE_ADDRESS.toLowerCase()) {
    return true
  }
  if (lower === NATIVE_ADDRESS_FOR_TRADING_API.toLowerCase()) {
    return true
  }
  if (AddressValidator.isNative(address, chain)) {
    return true
  }
  return false
}

/**
 * Curated ERC-20 contracts to probe for a chain (Data API–style “common holdings”).
 * Skips native placeholders; dedupes by lowercase address.
 */
export function getPortfolioErc20ProbeCandidates(chain: Chain): Erc20ProbeCandidate[] {
  if (chain === ChainEnum.Solana) {
    return []
  }
  const tokens = ERC20_ADDRESSES[chain]
  if (!tokens) {
    return []
  }
  const seen = new Set<string>()
  const out: Erc20ProbeCandidate[] = []
  for (const [symbol, raw] of Object.entries(tokens)) {
    if (typeof raw !== 'string' || raw.trim() === '') {
      continue
    }
    if (isNativePlaceholderAddress(raw, chain)) {
      continue
    }
    if (!isAddress(raw)) {
      continue
    }
    const address = raw.toLowerCase()
    if (seen.has(address)) {
      continue
    }
    seen.add(address)
    out.push({ symbol, address })
    if (out.length >= MAX_ERC20_PROBES_PER_CHAIN) {
      break
    }
  }
  return out
}

function defaultDecimalsForSymbolKey(symbolKey: string): number {
  const upper = symbolKey.toUpperCase()
  // tokens.ts: USDC/USDT/USDB are 6; DAI/WETH/WBTC/UNI are 18.
  if (
    upper.includes('USDC') ||
    upper.includes('USDT') ||
    upper.includes('USDB') ||
    upper.includes('AUSD') ||
    upper === 'CUSD_CELO' ||
    upper.includes('CUSD')
  ) {
    return 6
  }
  return 18
}

function resolveErc20Decimals(chain: Chain, address: string, symbolKey?: string): number {
  try {
    const local = getLocalTokenForLookup(chain, address)
    const decimals = local?.decimals
    if (
      typeof decimals === 'number' &&
      Number.isFinite(decimals) &&
      decimals >= 0 &&
      decimals <= 255
    ) {
      return decimals
    }
  } catch {
    // fall through
  }
  if (symbolKey) {
    return defaultDecimalsForSymbolKey(symbolKey)
  }
  return 18
}

function resolveErc20Symbol(chain: Chain, address: string, fallbackSymbol: string): string {
  try {
    const local = getLocalTokenForLookup(chain, address)
    const symbol = local?.symbol?.trim()
    if (symbol) {
      return symbol
    }
  } catch {
    // fall through
  }
  // TokenKey often looks like USDC_AVALANCHE — prefer short local symbol when available.
  const short = fallbackSymbol.includes('_') ? fallbackSymbol.split('_')[0] : fallbackSymbol
  return short || fallbackSymbol
}

export async function buildErc20FallbackBalanceRow(params: {
  chainId: number
  chain: Chain
  ownerAddress: string
  tokenAddress: string
  symbolKey: string
  rawBalance: BigNumber
  logContext: Record<string, unknown>
}): Promise<PortfolioTokenBalance | null> {
  const { chainId, chain, ownerAddress, tokenAddress, symbolKey, rawBalance, logContext } = params
  if (rawBalance.isZero()) {
    return null
  }
  const decimals = resolveErc20Decimals(chain, tokenAddress, symbolKey)
  const quantity = parseFloat(rawBalance.toString()) / Math.pow(10, decimals)
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return null
  }

  let priceUsd: number | null = null
  try {
    priceUsd = await getPriceInUsdFromChainAndAddress(chain as ChainEnum, tokenAddress)
  } catch (priceErr) {
    getLogger().debug('Portfolio.tokenBalances: ERC-20 price lookup failed; denominatedValue=0', {
      ...logContext,
      chainId,
      tokenAddress,
      error: priceErr instanceof Error ? priceErr.message : String(priceErr),
    })
  }
  const denominated =
    priceUsd != null && Number.isFinite(priceUsd) && priceUsd > 0 ? quantity * priceUsd : 0

  const ownerForId = ownerAddress.toLowerCase()
  let tokenProject: Awaited<ReturnType<typeof getTokenProjectData>> | null = null
  try {
    tokenProject = await getTokenProjectData(chain, tokenAddress)
  } catch (projectErr) {
    getLogger().debug(
      'Portfolio.tokenBalances: getTokenProjectData failed for ERC-20 fallback; continuing without project metadata',
      {
        ...logContext,
        chainId,
        tokenAddress,
        error: projectErr instanceof Error ? projectErr.message : String(projectErr),
      },
    )
  }

  const symbol = resolveErc20Symbol(chain, tokenAddress, symbolKey)
  const name = tokenProject?.name || symbol

  return {
    id: `tokenBalance_${ownerForId}_${chainId}_${tokenAddress}`,
    token: {
      id: `${chainId}:${tokenAddress}`,
      chain,
      address: tokenAddress,
      standard: TokenStandard.Erc20,
      symbol,
      name,
      decimals,
      project: tokenProject
        ? {
            id: tokenProject.id,
            name: tokenProject.name,
            logo: tokenProject.logo
              ? {
                  id: tokenProject.logo.id || tokenProject.logo.url || '',
                  url: tokenProject.logo.url,
                  __typename: GraphQLTypename.Image,
                }
              : undefined,
            logoUrl: tokenProject.logo?.url || undefined,
            isSpam: tokenProject.isSpam,
            safetyLevel: tokenProject.safetyLevel,
            spamCode:
              typeof tokenProject.spamCode === 'string'
                ? parseInt(tokenProject.spamCode) || null
                : typeof tokenProject.spamCode === 'number'
                ? tokenProject.spamCode
                : null,
          }
        : undefined,
    },
    quantity: quantity.toString(),
    denominatedValue: {
      id: `amount_${ownerForId}_${chainId}_${tokenAddress}`,
      value: denominated,
      currency: CurrencyEnum.Usd,
    },
    isHidden: false,
  }
}

export type ProbeErc20BalancesParams = {
  chainId: number
  ownerAddress: string
  logContext: Record<string, unknown>
  /** Injectable timeout (ms); defaults to caller-provided or interactive SLA via raceAgainstDeadline message. */
  timeoutMs: number
}

/**
 * Multicall3.balanceOf for curated commons on one EVM chain. Soft-fails to [].
 */
export async function probeErc20BalancesForChain(
  params: ProbeErc20BalancesParams,
): Promise<PortfolioTokenBalance[]> {
  const { chainId, ownerAddress, logContext, timeoutMs } = params

  if (!shouldProbeOnChainErc20Balance(chainId)) {
    getLogger().debug(
      'Portfolio.tokenBalances: Skipping ERC-20 balanceOf in exclusive Anvil mode',
      {
        ...logContext,
        chainId,
      },
    )
    return []
  }

  const chain = AddressValidator.validateChainFromChainIdSafe(chainId, 'chainId')
  if (!chain || chain === ChainEnum.Solana) {
    return []
  }
  if (!isAddress(ownerAddress)) {
    return []
  }

  const candidates = getPortfolioErc20ProbeCandidates(chain)
  if (candidates.length === 0) {
    return []
  }

  try {
    const { getRpcProviderByChainId } = await import('../../utils/rpc.js')
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      getLogger().debug('Portfolio.tokenBalances: No RPC provider for ERC-20 multicall; skipping', {
        ...logContext,
        chainId,
      })
      return []
    }

    const multicall = new Contract(MULTICALL3_ADDRESS, [...MULTICALL3_ABI], provider)
    const calls = candidates.map((c) => ({
      target: c.address,
      allowFailure: true,
      callData: ERC20_BALANCE_IFACE.encodeFunctionData('balanceOf', [ownerAddress]),
    }))

    const rows = await raceAgainstDeadline(
      multicall.aggregate3(calls),
      timeoutMs,
      `ERC-20 multicall timed out after ${timeoutMs}ms (chainId=${chainId})`,
    )

    if (!Array.isArray(rows) || rows.length === 0) {
      return []
    }

    const balances: PortfolioTokenBalance[] = []
    for (let i = 0; i < candidates.length; i++) {
      const result = rows[i] as
        | { success?: boolean; returnData?: string }
        | [boolean, string]
        | undefined
      if (!result) {
        continue
      }
      const success = Array.isArray(result) ? Boolean(result[0]) : Boolean(result.success)
      const returnData = Array.isArray(result) ? result[1] : result.returnData
      if (!success || !returnData || returnData === '0x') {
        continue
      }
      let raw: BigNumber
      try {
        const decoded = ERC20_BALANCE_IFACE.decodeFunctionResult('balanceOf', returnData)
        raw = BigNumber.from(decoded[0])
      } catch {
        continue
      }
      if (raw.isZero()) {
        continue
      }
      const candidate = candidates[i]
      const row = await buildErc20FallbackBalanceRow({
        chainId,
        chain,
        ownerAddress,
        tokenAddress: candidate.address,
        symbolKey: candidate.symbol,
        rawBalance: raw,
        logContext,
      })
      if (row) {
        balances.push(row)
      }
    }

    if (balances.length > 0) {
      getLogger().debug('Portfolio.tokenBalances: Fetched on-chain ERC-20 balances as fallback', {
        ...logContext,
        chainId,
        count: balances.length,
      })
    }
    return balances
  } catch (fallbackError) {
    getLogger().debug('Portfolio.tokenBalances: Failed to fetch ERC-20 balances as fallback', {
      ...logContext,
      chainId,
      error: fallbackError instanceof Error ? fallbackError.message : String(fallbackError),
    })
    return []
  }
}
