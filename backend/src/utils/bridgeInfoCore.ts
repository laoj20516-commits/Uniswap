/**
 * BridgeInfo 纯逻辑：类型与对 extensions.bridgeInfo 的解析。
 * 约定与 packages/token-list-bridge-utils verify.ts 一致：bridgeInfo[destChainId].tokenAddress。
 * server/utils/bridgeInfo.ts 从本文件导入所有现有功能并组合数据源。
 */

/** bridgeInfo map: chainId string -> { tokenAddress: string } */
export type BridgeInfoMap = Record<string, { tokenAddress: string }>

const HEX_ADDRESS_REGEX = /^0x[a-f0-9]{40}$/i

function isValidHexAddress(addr: string): boolean {
  return typeof addr === 'string' && HEX_ADDRESS_REGEX.test(addr.trim())
}

/** Token-like shape for bridgeInfo lookup (getLocalTokens / defaultTokenListService 返回的条目) */
export type TokenLikeForBridgeInfo = {
  chainId?: number | string
  address?: string
  extensions?: Record<string, unknown>
}

/**
 * 从 token 的 extensions 中取出 bridgeInfo。无或无效则返回 null。
 */
export function getBridgeInfoFromToken(
  token: TokenLikeForBridgeInfo | null | undefined
): BridgeInfoMap | null {
  if (!token?.extensions || typeof token.extensions !== 'object') {return null}
  const bridgeInfo = token.extensions['bridgeInfo']
  if (!bridgeInfo || typeof bridgeInfo !== 'object') {return null}
  return bridgeInfo as BridgeInfoMap
}

/**
 * 从 bridgeInfo 映射得到所有跨链变体 (chainId + address)。
 * 与 tokenlist-with-bridgeinfo 一致：extensions.bridgeInfo[destChainId].tokenAddress。
 */
export function getBridgedVariantsFromBridgeInfoMap(
  bridgeInfo: BridgeInfoMap | null | undefined
): Array<{ chainId: number; address: string }> {
  if (!bridgeInfo || typeof bridgeInfo !== 'object') {return []}

  const result: Array<{ chainId: number; address: string }> = []
  for (const chainIdStr of Object.keys(bridgeInfo)) {
    const chainId = parseInt(chainIdStr, 10)
    if (Number.isNaN(chainId)) {continue}
    const entry = bridgeInfo[chainIdStr]
    const addr = (entry?.tokenAddress ?? '').trim()
    if (addr && isValidHexAddress(addr)) {
      result.push({ chainId, address: addr.toLowerCase() })
    }
  }
  return result
}

/**
 * 从 bridgeInfo 映射得到有跨链变体的 chainId 列表。
 */
export function getBridgedChainIdsFromBridgeInfoMap(
  bridgeInfo: BridgeInfoMap | null | undefined
): number[] {
  return getBridgedVariantsFromBridgeInfoMap(bridgeInfo).map((v) => v.chainId)
}

/**
 * 从 bridgeInfo 映射中取目标链上的桥接地址。
 * bridgeInfo[targetChainId].tokenAddress 即为目标链上的地址。
 */
export function getBridgedAddressFromMap(
  bridgeInfo: BridgeInfoMap | null | undefined,
  targetChainId: number
): string | null {
  if (!bridgeInfo || typeof bridgeInfo !== 'object') {return null}

  const entry = bridgeInfo[String(targetChainId)]
  if (!entry?.tokenAddress) {return null}

  const addr = (entry.tokenAddress ?? '').trim()
  if (!addr || !isValidHexAddress(addr)) {return null}

  return addr
}
