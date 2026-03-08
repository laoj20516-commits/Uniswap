/**
 * LP Service Config
 *
 * NonfungiblePositionManager (NPM) addresses per chain.
 * Uniswap V3 NPM: 0xC36442b4a4522E871399CD717aBDD847Ab11FE88 (Ethereum, Polygon, Optimism, Arbitrum, Base, etc.)
 * @see https://docs.uniswap.org/contracts/v3/reference/periphery/NonfungiblePositionManager
 */

import { ChainId } from '../../../types/tradingApi.js'

/** NPM 地址：Uniswap V3 在多数 EVM 链上使用相同地址 */
const V3_NPM_ETHEREUM = '0xC36442b4a4522E871399CD717aBDD847Ab11FE88' as const

export const NPM_ADDRESS_BY_CHAIN_ID: Partial<Record<ChainId | number, string>> = {
  [ChainId._1]: V3_NPM_ETHEREUM,
  [ChainId._10]: V3_NPM_ETHEREUM,
  [ChainId._137]: V3_NPM_ETHEREUM,
  [ChainId._42161]: V3_NPM_ETHEREUM,
  [ChainId._8453]: V3_NPM_ETHEREUM,
  [ChainId._56]: V3_NPM_ETHEREUM,
  [ChainId._43114]: V3_NPM_ETHEREUM,
  [ChainId._324]: V3_NPM_ETHEREUM,
  [ChainId._42220]: V3_NPM_ETHEREUM,
  [ChainId._11155111]: V3_NPM_ETHEREUM,
  [ChainId._84532]: V3_NPM_ETHEREUM,
}

export function getNPMAddress(chainId: number): string | null {
  return NPM_ADDRESS_BY_CHAIN_ID[chainId] ?? null
}

/** V3Migrator: V2→V3 migration. Same address on mainnet, Arbitrum, etc. */
const V3_MIGRATOR = '0xa5644E29708357803b5A882D272c41cC0dF92B34' as const
export const V3_MIGRATOR_BY_CHAIN_ID: Partial<Record<ChainId | number, string>> = {
  [ChainId._1]: V3_MIGRATOR,
  [ChainId._10]: V3_MIGRATOR,
  [ChainId._137]: V3_MIGRATOR,
  [ChainId._42161]: V3_MIGRATOR,
  [ChainId._8453]: V3_MIGRATOR,
  [ChainId._56]: V3_MIGRATOR,
  [ChainId._43114]: V3_MIGRATOR,
  [ChainId._324]: V3_MIGRATOR,
  [ChainId._11155111]: V3_MIGRATOR,
}

export function getV3MigratorAddress(chainId: number): string | null {
  return V3_MIGRATOR_BY_CHAIN_ID[chainId] ?? null
}

/** Uniswap V2 Router02 - addLiquidity/removeLiquidity. Same address on many EVM chains. */
const V2_ROUTER = '0x7a250d5630B4cF539739dF2C5dAcb4c659F2488D' as const
export const V2_ROUTER_BY_CHAIN_ID: Partial<Record<ChainId | number, string>> = {
  [ChainId._1]: V2_ROUTER,
  [ChainId._10]: V2_ROUTER,
  [ChainId._137]: V2_ROUTER,
  [ChainId._42161]: V2_ROUTER,
  [ChainId._8453]: V2_ROUTER,
  [ChainId._56]: V2_ROUTER,
  [ChainId._43114]: V2_ROUTER,
  [ChainId._324]: V2_ROUTER,
  [ChainId._42220]: V2_ROUTER,
  [ChainId._11155111]: V2_ROUTER,
  [ChainId._84532]: V2_ROUTER,
}

export function getV2RouterAddress(chainId: number): string | null {
  return V2_ROUTER_BY_CHAIN_ID[chainId] ?? null
}

/** V4 PositionManager - from packages/uniswap-v4-subgraph networks.json */
const V4_PM_BY_CHAIN: Partial<Record<ChainId | number, string>> = {
  [ChainId._1]: '0xbD216513d74C8cf14cf4747E6AaA6420FF64ee9e',
  [ChainId._10]: '0x3C3Ea4B57a46241e54610e5f022E5c45859A1017',
  [ChainId._137]: '0x1Ec2eBf4F37E7363FDfe3551602425af0B3ceef9',
  [ChainId._42161]: '0xd88F38F930b7952f2DB2432Cb002E7abbF3dD869',
  [ChainId._8453]: '0x7C5f5A4bBd8fD63184577525326123B519429bDc',
  [ChainId._56]: '0x7A4a5c919aE2541AeD11041A1AEeE68f1287f95b',
  [ChainId._43114]: '0xB74b1F14d2754AcfcbBe1a221023a5cf50Ab8ACD',
  [ChainId._42220]: '0xf7965f3981e4D5BC383BfBCb61501763e9068CA9',
  [ChainId._11155111]: '0x4b2c77d209d3405f41a037ec6c77f7f5b8e2ca80',
  [ChainId._84532]: '0x4b2c77d209d3405f41a037ec6c77f7f5b8e2ca80',
  [ChainId._1868]: '0xC585E0f504613b5fBf874F21Af14c65260fB41fA',
  [ChainId._7777777]: '0xf66C7b99e2040f0D9b326B3b7c152E9663543D63',
  [ChainId._1301]: '0xf66C7b99e2040f0D9b326B3b7c152E9663543D63',
}

export function getV4PositionManagerAddress(chainId: number): string | null {
  return V4_PM_BY_CHAIN[chainId] ?? null
}
