/**
 * Factory for SwappableToken (Trading API response token shape).
 * Single place for token object construction; used by swappableTokensService and swappableTokensSameChain.
 * Matches GetSwappableTokensResponse['tokens'][number].
 *
 * 数据约定：
 * - 主网同链代币已完整配置于 packages/default-token-list/src/tokens/mainnet.json，经 build 产出
 *   packages/default-token-list/build/uniswap-default.tokenlist.json（chainified list，同链/跨链 bridgeInfo 同源）。
 * - Token 原始数据（address, chainId, symbol, name, decimals）来自该 tokenlist 或 backend 复制的 tokenlist。
 * - 调用方（swappableTokensSameChain、swappableTokensService）从该 tokenlist 读取后传入本工厂。
 * - chainId 统一经 swappableTokensConfig.getChainIdForSwappableTokenResponse 替换后写入响应。
 */

import type { SwappableToken } from '../../../types/index.js'
import type { Image } from '../../../types/dataSource.types.js'
import type { SafetyLevel } from '../../../types/index.js'
import { UNKNOWN_TOKEN_SYMBOL } from '../../../constants/chainAddresses.js'
import { getChainIdForSwappableTokenResponse } from '../config/swappableTokensConfig.js'

/**
 * Project 字段形状，供 createSwappableToken 使用。
 * 数据来源：backend/src/utils/getTokenProject.ts 的 getTokenProject(chainId, address) 返回值（logo、safetyLevel、isSpam）。
 */
export interface CreateSwappableTokenProject {
  logo: Image | { url: string } | null
  safetyLevel: SafetyLevel
  isSpam: boolean
}

/**
 * Create SwappableToken with standardized format (address, chainId, name, symbol, project, isSpam, decimals).
 * Matches GetSwappableTokensResponse['tokens'][number].
 */
export function createSwappableToken(
  address: string,
  chainId: number,
  decimals: number,
  symbol: string,
  name: string,
  project: CreateSwappableTokenProject
): SwappableToken {
  const finalDecimals = decimals !== undefined && decimals !== null ? decimals : 18
  const finalSymbol = symbol.trim() || UNKNOWN_TOKEN_SYMBOL
  const finalName = name.trim() || 'Unknown Token'
  const finalIsSpam = project.isSpam

  const normalizedLogo: { url: string } | null = project.logo
    ? (('url' in project.logo && project.logo.url && project.logo.url.trim() !== '')
        ? { url: project.logo.url.trim() }
        : null)
    : null

  return {
    address: address.toLowerCase() as SwappableToken['address'],
    chainId: getChainIdForSwappableTokenResponse(chainId) as SwappableToken['chainId'],
    name: finalName,
    symbol: finalSymbol,
    project: {
      logo: normalizedLogo,
      safetyLevel: project.safetyLevel,
      isSpam: finalIsSpam,
    },
    isSpam: finalIsSpam,
    decimals: finalDecimals,
  } as SwappableToken
}
