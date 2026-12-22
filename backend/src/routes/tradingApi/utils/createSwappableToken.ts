/**
 * Factory for SwappableToken (Trading API response token shape).
 * Single place for token object construction; used by swappableTokensService.
 * Matches GetSwappableTokensResponse['tokens'][number].
 *
 * 数据约定：
 * - 主网同链代币已完整配置于 packages/default-token-list/src/tokens/mainnet.json，经 build 产出
 *   packages/default-token-list/build/uniswap-default.tokenlist.json（chainified list，同链/跨链 bridgeInfo 同源）。
 * - Token 原始数据（address, chainId, symbol, name, decimals）来自该 tokenlist 或 backend 复制的 tokenlist。
 * - 调用方（swappableTokensService）从 chainifiedTokenList 读取后传入本工厂。
 * - chainId 统一经 swappableTokensConfig.getChainIdForSwappableTokenResponse 替换后写入响应。
 */

import type { SwappableToken, SafetyLevel } from '../../../types/tradingApi.js'
import { UNKNOWN_TOKEN_SYMBOL } from '../../../constants/chainAddresses.js'
import { getChainIdForSwappableTokenResponse } from '../config/swappableTokensConfig.js'
import { resolveClientLogoUrl } from '../../../utils/logoUrl.js'

/**
 * Project 字段形状，供 createSwappableToken 使用。
 * 数据来源：backend/src/utils/getTokenProject.ts 的 getTokenProject(chainId, address) 返回值（logo、safetyLevel、isSpam）。
 * 与 OpenAPI TokenProject（logo: TokenProjectLogo | null, safetyLevel, isSpam）一致。
 */
export interface CreateSwappableTokenProject {
  logo: SwappableToken['project']['logo']
  safetyLevel: SafetyLevel
  isSpam: boolean
}

function normalizeSwappableTokenLogo(
  logo: CreateSwappableTokenProject['logo'],
): SwappableToken['project']['logo'] {
  const url = resolveClientLogoUrl(logo && 'url' in logo ? logo.url : undefined)
  return url ? { url } : null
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
  project: CreateSwappableTokenProject,
): SwappableToken {
  const finalDecimals = decimals !== undefined && decimals !== null ? decimals : 18
  const finalSymbol = symbol.trim() || UNKNOWN_TOKEN_SYMBOL
  const finalName = name.trim() || 'Unknown Token'
  const finalIsSpam = project.isSpam
  const normalizedLogo = normalizeSwappableTokenLogo(project.logo)

  const token: SwappableToken = {
    address: address.toLowerCase(),
    chainId: getChainIdForSwappableTokenResponse(chainId),
    name: finalName,
    symbol: finalSymbol,
    project: {
      logo: normalizedLogo,
      safetyLevel: project.safetyLevel,
      isSpam: finalIsSpam,
    },
    isSpam: finalIsSpam,
    decimals: finalDecimals,
  }

  return token
}
