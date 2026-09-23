import type {
  BridgeInfoEntry,
  BridgeInfoExtension,
  TokenInfo,
} from '@laotl5342/token-lists'
import { ChainId } from './constants/chainId.js'

/** Build bridgeInfo with string chainId keys (Uniswap Token List schema). */
export function bridgeInfoFor(
  entries: ReadonlyArray<readonly [ChainId, BridgeInfoEntry]>,
): BridgeInfoExtension {
  const bridgeInfo: Record<string, BridgeInfoEntry> = {}
  for (const [chainId, entry] of entries) {
    bridgeInfo[String(chainId)] = entry
  }
  return bridgeInfo
}

/** Merge bridgeInfo entries into an existing token (fixtures / manual lists). */
export function withBridgeInfo(
  base: TokenInfo,
  bridgeInfo: BridgeInfoExtension,
  patch?: Partial<Pick<TokenInfo, 'chainId' | 'address' | 'decimals'>>,
): TokenInfo {
  return {
    ...base,
    ...patch,
    extensions: {
      ...(base.extensions ?? {}),
      bridgeInfo: {
        ...(base.extensions?.bridgeInfo ?? {}),
        ...bridgeInfo,
      },
    },
  }
}

/**
 * Set bridgeInfo from chainify output only (do not keep stale manual bridgeInfo on L1).
 */
export function replaceBridgeInfo(
  base: TokenInfo,
  bridgeInfo: BridgeInfoExtension | Record<string, BridgeInfoEntry>,
  patch?: Partial<Pick<TokenInfo, 'chainId' | 'address' | 'decimals'>>,
): TokenInfo {
  const hasBridge =
    bridgeInfo != null && Object.keys(bridgeInfo as Record<string, BridgeInfoEntry>).length > 0
  if (!hasBridge) {
    if (!base.extensions?.bridgeInfo) {
      return patch ? { ...base, ...patch } : base
    }
    const { bridgeInfo: _removed, ...restExtensions } = base.extensions
    const extensions =
      Object.keys(restExtensions).length > 0 ? restExtensions : undefined
    return {
      ...base,
      ...patch,
      extensions,
    }
  }
  return {
    ...base,
    ...patch,
    extensions: {
      ...(base.extensions ?? {}),
      bridgeInfo,
    },
  }
}

export function mergeBridgeInfoMaps(
  target: Record<string, BridgeInfoEntry>,
  chainId: ChainId,
  entry: BridgeInfoEntry,
): void {
  target[String(chainId)] = entry
}
