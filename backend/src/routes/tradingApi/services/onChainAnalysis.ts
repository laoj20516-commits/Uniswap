/**
 * On-chain Analysis Service
 *
 * Service for performing on-chain analysis to detect suspicious patterns
 * and assess address risk based on transaction history and behavior.
 *
 * Also provides getTokenInfoOnChain for fetching token metadata (decimals, symbol, name) from chain.
 *
 * Chain / native currency: 与 packages/sdk-core 一致，每条链一个 Ether.onChain(chainId)，
 * 同一套 ETH 资产按 chainId 区分链；链上相关能力（chainId、原生币表示）从 @laotl5342/sdk-core 导入。
 */

import { Contract } from '@ethersproject/contracts'
import { Ether, WETH9 } from '@laotl5342/sdk-core'
import { logger } from '../../../utils/logger.js'
import { getRpcProviderByChainId } from '../../../utils/rpc.js'
import { getChainId } from '../../../graphql/client.js'
import { getTokenInfoFromRpcFile } from '../../../services/tokenInfoFromRpcLoader.js'
import type { OnChainAnalysisConfig } from '../config/trmConfig.js'
import type { Chain } from '../../../types/chain.js'
import { ERC20_BASIC_ABI } from '../../../constants/abis.js'
import { getChainFromChainId } from '../../../constants/chainAddresses.js'
import { isNativeTokenAddress } from '../../../graphql/utils/validation.js'

/**
 * On-chain Analysis Result
 */
export interface OnChainAnalysisResult {
  /** Whether the address should be blocked based on on-chain analysis */
  block: boolean
  /** Risk score (0-100, higher = more risky) */
  riskScore: number
  /** Detected suspicious patterns */
  suspiciousPatterns: string[]
  /** Transaction count */
  transactionCount: number
  /** Analysis metadata */
  metadata: Record<string, unknown>
}

/**
 * Suspicious Pattern Types
 */
export enum SuspiciousPattern {
  /** High frequency of small transactions (potential spam/scam) */
  HIGH_FREQUENCY_SMALL_TXS = 'HIGH_FREQUENCY_SMALL_TXS',
  /** Mixing service usage (Tornado Cash, etc.) */
  MIXING_SERVICE = 'MIXING_SERVICE',
  /** Known scam contract interaction */
  SCAM_CONTRACT = 'SCAM_CONTRACT',
  /** Unusual token transfers (honeypot, etc.) */
  UNUSUAL_TOKEN_TRANSFERS = 'UNUSUAL_TOKEN_TRANSFERS',
  /** Flash loan patterns */
  FLASH_LOAN_PATTERNS = 'FLASH_LOAN_PATTERNS',
  /** Rug pull patterns */
  RUG_PULL_PATTERNS = 'RUG_PULL_PATTERNS',
  /** Phishing patterns */
  PHISHING_PATTERNS = 'PHISHING_PATTERNS',
}

/**
 * Analyze address on-chain behavior
 *
 * @param address - Address to analyze
 * @param chain - Chain identifier
 * @param config - On-chain analysis configuration
 * @returns On-chain analysis result
 */
export async function analyzeOnChain(
  address: string,
  chain: Chain | string,
  config: OnChainAnalysisConfig
): Promise<OnChainAnalysisResult | null> {
  if (!config.enabled) {
    return null
  }

  const normalizedAddress = address.toLowerCase().trim()

  try {
    const chainId = typeof chain === 'string' ? getChainId(chain as Chain) : getChainId(chain)
    const provider = getRpcProviderByChainId(chainId)

    if (!provider) {
      logger.warn('On-chain Analysis: No RPC provider available', {
        address: normalizedAddress,
        chain,
        chainId,
      })
      return null
    }

    // Get transaction count
    const transactionCount = await provider.getTransactionCount(normalizedAddress, 'latest')

    // If transaction count is below threshold, consider it low risk
    if (transactionCount < (config.minTransactionCount || 10)) {
      const metadata: Record<string, unknown> = { reason: 'Low transaction count' }
      if (typeof chainId === 'number' && Object.prototype.hasOwnProperty.call(WETH9, chainId)) {
        const native = Ether.onChain(chainId)
        metadata.nativeCurrency = { symbol: native.symbol, name: native.name, decimals: native.decimals, chainId: native.chainId }
      }
      return {
        block: false,
        riskScore: 0,
        suspiciousPatterns: [],
        transactionCount,
        metadata,
      }
    }

    // Analyze transaction history
    const suspiciousPatterns: string[] = []
    let riskScore = 0

    // Check for high frequency of small transactions
    // This is a simplified check - in production, you'd analyze actual transaction history
    if (transactionCount > 100) {
      // High transaction count could indicate spam/scam activity
      suspiciousPatterns.push(SuspiciousPattern.HIGH_FREQUENCY_SMALL_TXS)
      riskScore += 20
    }

    // Check for known mixing services (simplified - would need actual contract address checks)
    // This would require checking against a database of known mixing service addresses
    if (config.patternDetection) {
      // In production, check against known mixing service addresses
      // For now, this is a placeholder
    }

    // Check for known scam contracts (simplified)
    // This would require checking against a database of known scam contract addresses
    if (config.patternDetection) {
      // In production, check against known scam contract addresses
      // For now, this is a placeholder
    }

    // Determine if address should be blocked
    // Block if risk score is above threshold (e.g., 70)
    const shouldBlock = riskScore >= 70

    logger.debug('On-chain Analysis: Completed', {
      address: normalizedAddress,
      chain,
      transactionCount,
      riskScore,
      suspiciousPatterns,
      block: shouldBlock,
    })

    const metadata: Record<string, unknown> = {
      analysisDepth: config.analysisDepth || 1000,
      minTransactionCount: config.minTransactionCount || 10,
    }
    if (typeof chainId === 'number' && Object.prototype.hasOwnProperty.call(WETH9, chainId)) {
      const native = Ether.onChain(chainId)
      metadata.nativeCurrency = { symbol: native.symbol, name: native.name, decimals: native.decimals, chainId: native.chainId }
    }
    return {
      block: shouldBlock,
      riskScore,
      suspiciousPatterns,
      transactionCount,
      metadata,
    }
  } catch (error) {
    logger.error('On-chain Analysis: Failed', {
      error: error instanceof Error ? error.message : String(error),
      address: normalizedAddress,
      chain,
    })
    return null
  }
}

const TOKEN_INFO_TIMEOUT_MS = 3000

/**
 * 从链上获取代币信息（decimals, symbol, name），供 indicative_quote 等使用
 *
 * @param tokenAddress - Token contract address
 * @param chainId - Chain ID
 * @returns Token info or null if fetch failed / timeout
 */
export async function getTokenInfoOnChain(
  tokenAddress: string,
  chainId: number
): Promise<{ decimals: number; symbol: string; name: string } | null> {
  // 优先使用本地 tokenInfoFromRpc.json，避免 RPC 超时刷屏
  const fromFile = getTokenInfoFromRpcFile(chainId, tokenAddress)
  if (fromFile && fromFile.symbol && fromFile.symbol !== 'UNKNOWN' && fromFile.name && fromFile.name !== 'Unknown Token') {
    return fromFile
  }

  // 原生（null/''/占位符）不调 RPC，与 validation.isNativeTokenAddress 统一
  if (tokenAddress == null || (typeof tokenAddress === 'string' && tokenAddress.trim() === '')) return null
  const chain = getChainFromChainId(chainId) ?? undefined
  if (isNativeTokenAddress(tokenAddress, chain)) return null

  let timeoutId: ReturnType<typeof setTimeout> | null = null
  try {
    const provider = getRpcProviderByChainId(chainId)
    if (!provider) {
      logger.debug('getTokenInfoOnChain: RPC provider not available', { chainId })
      return null
    }
    const tokenContract = new Contract(tokenAddress, ERC20_BASIC_ABI, provider)
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error('Token info request timeout')), TOKEN_INFO_TIMEOUT_MS)
    })
    const infoPromise = Promise.all([
      tokenContract.decimals(),
      tokenContract.symbol(),
      tokenContract.name(),
    ])
    const [decimals, symbol, name] = await Promise.race([infoPromise, timeoutPromise])
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
    const decimalsNum = typeof decimals === 'number' ? decimals : (decimals as { toNumber?: () => number })?.toNumber?.() ?? 18
    return {
      decimals: decimalsNum,
      symbol: (symbol ?? '').toString().trim() || '',
      name: (name ?? 'Unknown Token').toString().trim() || 'Unknown Token',
    }
  } catch (error) {
    if (timeoutId) {
      clearTimeout(timeoutId)
      timeoutId = null
    }
    const errorMessage = error instanceof Error ? error.message : String(error)
    const isNetworkError =
      errorMessage.includes('could not detect network') ||
      errorMessage.includes('noNetwork') ||
      errorMessage.includes('NETWORK_ERROR')
    const isTimeoutError = errorMessage.includes('timeout')
    if (isNetworkError && process.env.VERBOSE_LOGS === 'true') {
      logger.debug('getTokenInfoOnChain: network error', { tokenAddress, chainId, error: errorMessage })
    } else if (isTimeoutError) {
      logger.warn('getTokenInfoOnChain: timeout', { tokenAddress, chainId })
    } else if (process.env.VERBOSE_LOGS === 'true') {
      logger.debug('getTokenInfoOnChain: error', { tokenAddress, chainId, error: errorMessage })
    }
    return null
  }
}

/**
 * Batch analyze addresses on-chain
 *
 * @param addresses - Array of addresses to analyze
 * @param chain - Chain identifier
 * @param config - On-chain analysis configuration
 * @returns Array of on-chain analysis results
 */
export async function analyzeAddressesOnChain(
  addresses: string[],
  chain: Chain | string,
  config: OnChainAnalysisConfig
): Promise<(OnChainAnalysisResult | null)[]> {
  return Promise.all(
    addresses.map((address) => analyzeOnChain(address, chain, config))
  )
}

