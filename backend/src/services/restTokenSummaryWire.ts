/**
 * REST token summary wire (SearchToken JSON shape) for ListPools pair metadata.
 * Aligns with @uniswap/client-search Token JSON and frontend searchTokenToCurrencyInfo.
 */

import { getChainFromChainId } from '../constants/chainAddresses.js'
import { getLocalTokenForLookup } from '../graphql/services/localDataService.js'
import { getProxiedImageUrl } from '../utils/getTokenProject.js'
import type { LocalTokenDataSource } from '../types/dataSource.types.js'
import {
  FeeData,
  Token as SearchToken,
  TokenProtectionInfo,
} from '@uniswap/client-search/dist/search/v1/api_pb.js'
import type { JsonObject } from '@bufbuild/protobuf'

function applySafetyLevelToSearchToken(searchToken: SearchToken, token: LocalTokenDataSource): void {
  const safetyLevel = token.project?.safetyLevel || token.protectionInfo?.result
  if (!safetyLevel) {
    return
  }
  const level = String(safetyLevel).toUpperCase()
  if (level === 'VERIFIED' || level === 'BENIGN') {
    searchToken.safetyLevel = 'VERIFIED'
  } else if (level === 'SPAM' || level === 'BLOCKED' || level === 'MALICIOUS') {
    searchToken.safetyLevel = 'SPAM'
  } else if (
    level === 'UNKNOWN' ||
    level === 'WARNING' ||
    level === 'MEDIUM_WARNING' ||
    level === 'STRONG_WARNING'
  ) {
    searchToken.safetyLevel = 'UNKNOWN'
  }
}

function applyFeeDataToSearchToken(searchToken: SearchToken, token: LocalTokenDataSource): void {
  const blockaidFees = token.protectionInfo?.blockaidFees
  const hasFeeData = token.feeData || blockaidFees
  if (!hasFeeData) {
    return
  }

  const searchFeeData = new FeeData()
  if (token.feeData?.buyFeeBps !== undefined) {
    searchFeeData.buyFeeBps = String(token.feeData.buyFeeBps)
  } else if (blockaidFees?.buy !== undefined) {
    searchFeeData.buyFeeBps = String(blockaidFees.buy)
  }

  if (token.feeData?.sellFeeBps !== undefined) {
    searchFeeData.sellFeeBps = String(token.feeData.sellFeeBps)
  } else if (blockaidFees?.sell !== undefined) {
    searchFeeData.sellFeeBps = String(blockaidFees.sell)
  }

  if (searchFeeData.buyFeeBps !== undefined || searchFeeData.sellFeeBps !== undefined) {
    searchToken.feeData = searchFeeData
  }
}

function applyProtectionInfoToSearchToken(
  searchToken: SearchToken,
  token: LocalTokenDataSource,
  chainId: number,
  tokenAddress: string,
): void {
  if (!token.protectionInfo?.result) {
    return
  }
  const address = tokenAddress.toLowerCase()
  searchToken.protectionInfo = new TokenProtectionInfo({
    result: String(token.protectionInfo.result).toUpperCase(),
    tokenId: `${chainId}:${address}`,
    chainId,
    address,
    attackTypes: Array.isArray(token.protectionInfo.attackTypes)
      ? token.protectionInfo.attackTypes.map((at) =>
          typeof at === 'string' ? at.toUpperCase() : String(at).toUpperCase(),
        )
      : [],
    updatedAt: 0,
  })
}

function localTokenToSearchToken(token: LocalTokenDataSource, chainId: number, address: string): SearchToken | null {
  let tokenAddress = address.toLowerCase()
  if (!tokenAddress && token.id) {
    const parts = token.id.split(':')
    tokenAddress = parts.length === 2 ? parts[1].toLowerCase() : token.id.toLowerCase()
  }
  if (!tokenAddress) {
    return null
  }

  const logoURI = token.project?.logoURI || token.logoURI
  const proxiedLogoUrl = logoURI ? getProxiedImageUrl(logoURI) : null

  const searchToken = new SearchToken({
    chainId,
    address: tokenAddress,
    symbol: token.symbol || '',
    name: token.name || '',
    decimals: token.decimals ?? 18,
    logoUrl: proxiedLogoUrl || undefined,
  })

  applySafetyLevelToSearchToken(searchToken, token)
  applyFeeDataToSearchToken(searchToken, token)
  applyProtectionInfoToSearchToken(searchToken, token, chainId, tokenAddress)

  return searchToken
}

/**
 * Build SearchToken-shaped JSON for ListPools `token0Summary` / `token1Summary` wire fields.
 */
export function buildRestTokenSummaryWire(
  chainId: number,
  tokenAddress: string,
): JsonObject | undefined {
  const chain = getChainFromChainId(chainId)
  if (!chain) {
    return undefined
  }

  const localToken = getLocalTokenForLookup(chain, tokenAddress)
  if (!localToken) {
    return undefined
  }

  const searchToken = localTokenToSearchToken(localToken, chainId, tokenAddress)
  if (!searchToken) {
    return undefined
  }

  return searchToken.toJson() as JsonObject
}
