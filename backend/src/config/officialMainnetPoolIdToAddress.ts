/**
 * Official Ethereum mainnet pool contract addresses used by Uniswap interface routing.
 * Addresses computed via @laotl5342/v2-sdk Pair.getAddress / @laotl5342/v3-sdk Pool.getAddress
 * (same factories as app.uniswap.org / smart-order-router hub pools).
 *
 * Keys in getOfficialMainnetPoolIdToAddressMap are bytes32(left-padded address) aliases for
 * subgraph / quote payloads that emit 64-char ids.
 */
import { MAINNET_CHAIN_ID } from '../constants/chainAddresses.js'

export const MAINNET_WBTC = '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599'
export const MAINNET_WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'
export const MAINNET_USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48'
export const MAINNET_USDT = '0xdac17f958d2ee523a2206206994597c13d831ec7'
export const MAINNET_DAI = '0x6b175474e89094c44da98b954eedeac495271d0f'

/** Normalize to lowercase 42-char pool/pair contract address. */
export function normalizePoolContractAddress(address: string): string | null {
  const lower = address.trim().toLowerCase()
  return /^0x[a-f0-9]{40}$/.test(lower) ? lower : null
}

/**
 * bytes32 pool id form used by some quote/subgraph payloads for V2/V3 contracts:
 * 0x + 24 zero bytes + 20-byte address.
 */
export function addressToBytes32PoolId(address42: string): string | null {
  const normalized = normalizePoolContractAddress(address42)
  if (!normalized) {
    return null
  }
  return `0x${'0'.repeat(24)}${normalized.slice(2)}`
}

export type OfficialMainnetPoolEntry = {
  /** 42-char pair/pool contract on Ethereum mainnet */
  address: string
  protocolVersion: 'V2' | 'V3'
  feeTier?: number
  token0: string
  token1: string
  label: string
}

/** @deprecated Prefer OFFICIAL_MAINNET_PRODUCTION_ROUTING_POOLS filtered by pair. */
export const OFFICIAL_MAINNET_WBTC_WETH_POOLS: readonly OfficialMainnetPoolEntry[] = [
  {
    address: '0xbb2b8038a1640196fbe3e38816f3e67cba72d940',
    protocolVersion: 'V2',
    token0: MAINNET_WBTC,
    token1: MAINNET_WETH,
    label: 'WBTC/WETH V2',
  },
  {
    address: '0xcbcdf9626bc03e24f779434178a73a0b4bad62ed',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: MAINNET_WBTC,
    token1: MAINNET_WETH,
    label: 'WBTC/WETH V3 0.3%',
  },
  {
    address: '0x4585fe77225b41b697c938b018e2ac67ac5a20c0',
    protocolVersion: 'V3',
    feeTier: 500,
    token0: MAINNET_WBTC,
    token1: MAINNET_WETH,
    label: 'WBTC/WETH V3 0.05%',
  },
] as const

/** @deprecated Prefer OFFICIAL_MAINNET_PRODUCTION_ROUTING_POOLS filtered by pair. */
export const OFFICIAL_MAINNET_WETH_USDC_POOLS: readonly OfficialMainnetPoolEntry[] = [
  {
    address: '0xb4e16d0168e52d35cacd2c6185b44281ec28c9dc',
    protocolVersion: 'V2',
    token0: MAINNET_USDC,
    token1: MAINNET_WETH,
    label: 'USDC/WETH V2',
  },
  {
    address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
    protocolVersion: 'V3',
    feeTier: 500,
    token0: MAINNET_USDC,
    token1: MAINNET_WETH,
    label: 'USDC/WETH V3 0.05%',
  },
  {
    address: '0x8ad599c3a0ff1de082011efddc58f1908eb6e6d8',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: MAINNET_USDC,
    token1: MAINNET_WETH,
    label: 'USDC/WETH V3 0.3%',
  },
] as const

/**
 * Production-routed mainnet hub pools (quick-select tokens + multihop intermediates).
 * Matches smart-order-router v2MockPools / AlphaRouter hub coverage on mainnet.
 */
export const OFFICIAL_MAINNET_PRODUCTION_ROUTING_POOLS: readonly OfficialMainnetPoolEntry[] = [
  ...OFFICIAL_MAINNET_WBTC_WETH_POOLS,
  ...OFFICIAL_MAINNET_WETH_USDC_POOLS,
  {
    address: '0x0d4a11d5eeaac28ec3f61d100daf4d40471f1852',
    protocolVersion: 'V2',
    token0: MAINNET_USDT,
    token1: MAINNET_WETH,
    label: 'USDT/WETH V2',
  },
  {
    address: '0x11b815efb8f581194ae79006d24e0d814b7697f6',
    protocolVersion: 'V3',
    feeTier: 500,
    token0: MAINNET_USDT,
    token1: MAINNET_WETH,
    label: 'USDT/WETH V3 0.05%',
  },
  {
    address: '0x4e68ccd3e89f51c3074ca5072bbac773960dfa36',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: MAINNET_USDT,
    token1: MAINNET_WETH,
    label: 'USDT/WETH V3 0.3%',
  },
  {
    address: '0xa478c2975ab1ea89e8196811f811a061b0a26583',
    protocolVersion: 'V2',
    token0: MAINNET_DAI,
    token1: MAINNET_WETH,
    label: 'DAI/WETH V2',
  },
  {
    address: '0x60594a405d53811d3bc4766596efd80fd545a270',
    protocolVersion: 'V3',
    feeTier: 500,
    token0: MAINNET_DAI,
    token1: MAINNET_WETH,
    label: 'DAI/WETH V3 0.05%',
  },
  {
    address: '0xc2e9f25be6257c210d7adf0d4cd6e3e881ba25f8',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: MAINNET_DAI,
    token1: MAINNET_WETH,
    label: 'DAI/WETH V3 0.3%',
  },
  {
    address: '0x3041cbd36888becc7cbbcb0045e3b1f144466f5f',
    protocolVersion: 'V2',
    token0: MAINNET_USDC,
    token1: MAINNET_USDT,
    label: 'USDC/USDT V2',
  },
  {
    address: '0x7858e59e0c01ea06df3af3d20ac7b0003275d4bf',
    protocolVersion: 'V3',
    feeTier: 500,
    token0: MAINNET_USDC,
    token1: MAINNET_USDT,
    label: 'USDC/USDT V3 0.05%',
  },
  {
    address: '0xee4cf3b78a74affa38c6a926282bcd8b5952818d',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: MAINNET_USDC,
    token1: MAINNET_USDT,
    label: 'USDC/USDT V3 0.3%',
  },
  {
    address: '0xae461ca67b15dc8dc81ce7615e0320da1a9ab8d5',
    protocolVersion: 'V2',
    token0: MAINNET_USDC,
    token1: MAINNET_DAI,
    label: 'USDC/DAI V2',
  },
  {
    address: '0x6c6bc977e13df9b0de53b251522280bb72383700',
    protocolVersion: 'V3',
    feeTier: 500,
    token0: MAINNET_USDC,
    token1: MAINNET_DAI,
    label: 'USDC/DAI V3 0.05%',
  },
  {
    address: '0xa63b490aa077f541c9d64bfc1cc0db2a752157b5',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: MAINNET_USDC,
    token1: MAINNET_DAI,
    label: 'USDC/DAI V3 0.3%',
  },
  {
    address: '0xb20bd5d04be54f870d5c0d3ca85d82b34b836405',
    protocolVersion: 'V2',
    token0: MAINNET_DAI,
    token1: MAINNET_USDT,
    label: 'DAI/USDT V2',
  },
  {
    address: '0x6f48eca74b38d2936b02ab603ff4e36a6c0e3a77',
    protocolVersion: 'V3',
    feeTier: 500,
    token0: MAINNET_DAI,
    token1: MAINNET_USDT,
    label: 'DAI/USDT V3 0.05%',
  },
  {
    address: '0x4773e2c1c0b400a16dfec4ca6e305141859a5542',
    protocolVersion: 'V3',
    feeTier: 3000,
    token0: MAINNET_DAI,
    token1: MAINNET_USDT,
    label: 'DAI/USDT V3 0.3%',
  },
] as const

function buildPoolIdToAddressEntries(addresses: readonly string[]): Record<string, string> {
  const result: Record<string, string> = {}
  for (const raw of addresses) {
    const addr42 = normalizePoolContractAddress(raw)
    if (!addr42) {
      continue
    }
    result[addr42] = addr42
    const bytes32 = addressToBytes32PoolId(addr42)
    if (bytes32) {
      result[bytes32] = addr42
    }
  }
  return result
}

/** Official mainnet poolId (64-char bytes32 alias) → contract address (42-char) overlay for tier-C local quotes. */
export function getOfficialMainnetPoolIdToAddressMap(): Record<string, string> {
  return buildPoolIdToAddressEntries(
    OFFICIAL_MAINNET_PRODUCTION_ROUTING_POOLS.map((p) => p.address),
  )
}

export function getOfficialPoolIdToAddressForChain(chainId: number): Record<string, string> {
  if (chainId !== MAINNET_CHAIN_ID) {
    return {}
  }
  return getOfficialMainnetPoolIdToAddressMap()
}
