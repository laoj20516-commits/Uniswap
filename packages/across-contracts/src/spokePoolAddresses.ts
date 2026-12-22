/**
 * Across SpokePool deployments — sourced from across-protocol/contracts broadcast/deployed-addresses.json.
 */
import deployedData from '../data/deployed-spoke-pools.json'

export type AcrossChainContracts = {
  chainName: string
  SpokePool?: string
  SpokePoolPeriphery?: string
  MulticallHandler?: string
  CounterfactualDepositSpokePool?: string
}

export type AcrossDeployedSpokePools = {
  source: string
  syncedAt: string
  chains: Record<string, AcrossChainContracts>
}

export const ACROSS_DEPLOYED_SPOKE_POOLS = deployedData as AcrossDeployedSpokePools

const EVM_ADDRESS = /^0x[a-fA-F0-9]{40}$/

export function isEvmAddress(address: string | undefined | null): address is string {
  return typeof address === 'string' && EVM_ADDRESS.test(address)
}

/** Primary SpokePool for chain (Across Swap API deposit target on origin chain). */
export function resolveSpokePoolAddress(chainId: number): string | undefined {
  const entry = ACROSS_DEPLOYED_SPOKE_POOLS.chains[String(chainId)]
  const addr = entry?.SpokePool
  return isEvmAddress(addr) ? addr : undefined
}

/** All known Across swap/bridge contract targets on a chain (SpokePool + periphery + multicall). */
export function getAcrossSwapTargetAddresses(chainId: number): string[] {
  const entry = ACROSS_DEPLOYED_SPOKE_POOLS.chains[String(chainId)]
  if (!entry) {
    return []
  }
  const out: string[] = []
  for (const key of [
    'SpokePool',
    'SpokePoolPeriphery',
    'MulticallHandler',
    'CounterfactualDepositSpokePool',
  ] as const) {
    const addr = entry[key]
    if (isEvmAddress(addr)) {
      out.push(addr)
    }
  }
  return out
}

export function isKnownAcrossSwapTarget(chainId: number, address: string): boolean {
  if (!isEvmAddress(address)) {
    return false
  }
  const lower = address.toLowerCase()
  return getAcrossSwapTargetAddresses(chainId).some((a) => a.toLowerCase() === lower)
}

export function getAcrossChainContracts(chainId: number): AcrossChainContracts | undefined {
  return ACROSS_DEPLOYED_SPOKE_POOLS.chains[String(chainId)]
}

/** @deprecated Prefer resolveSpokePoolAddress — kept for Ethereum mainnet constant parity. */
export const ACROSS_ETHEREUM_SPOKE_POOL =
  resolveSpokePoolAddress(1) ?? '0x5c7BCd6E7De5423a257D81B442095A1a6ced35C5'
