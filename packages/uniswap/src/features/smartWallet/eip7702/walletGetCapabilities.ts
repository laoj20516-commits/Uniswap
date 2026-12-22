import {
  EIP7702_SUPPORTED_CHAIN_IDS,
  isEip7702SupportedChainId,
} from 'uniswap/src/features/smartWallet/eip7702/supportedChainIds'

export type WalletCapabilityStatus = 'supported' | 'ready' | 'unsupported'

export type WalletChainCapabilities = {
  atomic: { status: WalletCapabilityStatus; optional?: boolean }
  eip7702: { status: WalletCapabilityStatus; optional?: boolean }
}

export type WalletCapabilitiesByChain = Record<string, WalletChainCapabilities>

export function toHexChainId(chainId: number): `0x${string}` {
  return `0x${chainId.toString(16)}`
}

/** EIP-5792 capabilities advertised by Uniswap Extension / Playwright wallet mocks. */
export function buildUniswapWalletCapabilitiesForChainIds(
  chainIds: readonly number[],
): WalletCapabilitiesByChain {
  const capabilities: WalletCapabilitiesByChain = {}
  for (const chainId of chainIds) {
    if (!isEip7702SupportedChainId(chainId)) {
      continue
    }
    capabilities[toHexChainId(chainId)] = {
      atomic: { status: 'supported', optional: false },
      eip7702: { status: 'supported', optional: false },
    }
  }
  return capabilities
}

/** Default chains when a dapp omits `chainIds` on `wallet_getCapabilities`. */
export function buildDefaultUniswapWalletCapabilities(): WalletCapabilitiesByChain {
  return buildUniswapWalletCapabilitiesForChainIds(EIP7702_SUPPORTED_CHAIN_IDS)
}

/**
 * Embedded wallet has no `wallet_sendCalls` / EIP-5792 atomic batch path.
 * Advertise `unsupported` so wagmi settles cleanly instead of throwing MethodNotFound.
 */
export function buildUnsupportedWalletCapabilitiesForChainIds(
  chainIds: readonly number[],
): WalletCapabilitiesByChain {
  const capabilities: WalletCapabilitiesByChain = {}
  for (const chainId of chainIds) {
    if (!Number.isFinite(chainId) || chainId <= 0) {
      continue
    }
    capabilities[toHexChainId(chainId)] = {
      atomic: { status: 'unsupported' },
      eip7702: { status: 'unsupported' },
    }
  }
  return capabilities
}

/**
 * EmbeddedWalletProvider `wallet_getCapabilities` — params[1] chainIds, else `fallbackChainId`.
 */
export function resolveEmbeddedWalletGetCapabilities(
  params: unknown[] | undefined,
  fallbackChainId: number,
): WalletCapabilitiesByChain {
  const chainIds = parseWalletGetCapabilitiesChainIds(params)
  return buildUnsupportedWalletCapabilitiesForChainIds(
    chainIds ?? [fallbackChainId],
  )
}

/**
 * EIP-5792 / viem: `wallet_getCapabilities` params are `[address, chainIds?]`.
 * Never treat `params[0]` (EOA) as chain IDs — that keys capabilities by the address string.
 */
export function parseWalletGetCapabilitiesChainIds(params: unknown[] | undefined): number[] | null {
  const requested = params?.[1]
  if (!Array.isArray(requested) || requested.length === 0) {
    return null
  }
  const chainIds: number[] = []
  for (const entry of requested) {
    if (typeof entry === 'number' && Number.isFinite(entry)) {
      chainIds.push(entry)
      continue
    }
    if (typeof entry === 'string' && entry.length > 0) {
      const parsed = Number.parseInt(entry, entry.startsWith('0x') || entry.startsWith('0X') ? 16 : 10)
      if (Number.isFinite(parsed)) {
        chainIds.push(parsed)
      }
    }
  }
  return chainIds.length > 0 ? chainIds : null
}

/** Uniswap Extension / local Hardhat–Playwright closed-loop response for `wallet_getCapabilities`. */
export function resolveUniswapWalletGetCapabilities(
  params: unknown[] | undefined,
): WalletCapabilitiesByChain {
  const chainIds = parseWalletGetCapabilitiesChainIds(params)
  return chainIds
    ? buildUniswapWalletCapabilitiesForChainIds(chainIds)
    : buildDefaultUniswapWalletCapabilities()
}
