/**
 * Official gateway-shaped protectionInfo rows (bundled fixture, no Blockaid API).
 * Source: backend/scripts/fixtures/TokenProjects.mainnet-quick.official-reference.json
 */
import { getChainId } from '../../constants/chainAddresses.js'
import type { BlockaidFees, ProtectionInfo } from '../../types/dataSource.types.js'
import type { Chain } from '../../types/graphql.js'
import { Chain as ChainEnum } from '../../types/graphql.js'

/** Mainnet verified blue chips from tokenProjects quick-row fixture. */
const MAINNET_REFERENCE_ROWS: ReadonlyArray<{
  address: string
  protectionInfo: ProtectionInfo
}> = [
  {
    address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
    protectionInfo: {
      result: 'BENIGN',
      attackTypes: [],
      blockaidFees: { buy: 0, sell: 0 },
    },
  },
  {
    address: '0xdac17f958d2ee523a2206206994597c13d831ec7',
    protectionInfo: {
      result: 'BENIGN',
      attackTypes: [],
      blockaidFees: { buy: 0, sell: 0 },
    },
  },
  {
    address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
    protectionInfo: {
      result: 'BENIGN',
      attackTypes: [],
      blockaidFees: { buy: 0, sell: 0, transfer: 0 },
    },
  },
  {
    address: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
    protectionInfo: {
      result: 'BENIGN',
      attackTypes: [],
      blockaidFees: { buy: 0, sell: 0 },
    },
  },
]

const referenceByKey = new Map<string, ProtectionInfo>()

for (const row of MAINNET_REFERENCE_ROWS) {
  const chainId = getChainId(ChainEnum.Ethereum)
  referenceByKey.set(`${chainId}:${row.address.toLowerCase()}`, row.protectionInfo)
}

export function getOfficialReferenceProtectionInfo(
  chain: Chain,
  address: string,
): ProtectionInfo | null {
  if (!address?.startsWith('0x')) {
    return null
  }
  const chainId = getChainId(chain)
  return referenceByKey.get(`${chainId}:${address.toLowerCase()}`) ?? null
}

/** Default blockaidFees for verified tokens without a per-token fixture row. */
export function officialVerifiedDefaultBlockaidFees(): BlockaidFees {
  return { buy: 0, sell: 0 }
}
