/**
 * 统一 Token Logo URL 解析逻辑
 *
 * ✅ 与前端完全一致：以 apps/web/src/utils/getInitialLogoURL.ts 为唯一标准
 * Backend MUST match frontend; frontend is source of truth:
 * - apps/web/src/utils/getInitialLogoURL.ts - getInitialLogoUrl(address, chainId, backupImg)
 *
 * 使用场景与地址格式区分：
 * | 场景 | 地址格式 | 说明 |
 * |------|----------|------|
 * | Trading API | 0x0000... | 通用占位符，必须结合 chainId 才能确定是哪条链的原生 |
 * | GraphQL/chainInfo | DEFAULT_NATIVE_ADDRESS / 链特定地址 | Polygon=0x...1010, BNB=0xb8c7..., Celo=0x471e..., 其他=DEFAULT_NATIVE_ADDRESS |
 * | 无 chain 上下文 | 0x0000... | 回退为主网 ETH logo |
 *
 * 解析优先级（与前端 getInitialLogoUrl 完全一致）：
 * 1. Celo 包装原生代币特殊处理：返回 CELO logo
 * 2. 原生代币 (DEFAULT_NATIVE_ADDRESS/0x0000.../链特定地址/null/undefined)：优先本地文件，否则链原生 logo
 * 3. 非原生代币：优先本地文件，否则 backupLogoUrl，否则 GitHub Uniswap assets
 */

import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { dirname } from 'path'
import type { Maybe } from '../constants/chainAddresses.js'
import { getChainFromChainId } from '../constants/chainAddresses.js'
import { currencyFromChainIdAndAddress, isNativeCurrency, isToken } from '../graphql/utils/currencyResolver.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { getLocalLogoPath } from '../graphql/services/localDataService.js'
import { getAbsoluteLogoUrl } from './logoUrl.js'
const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const WEB_DATA_DIR = path.resolve(__dirname, '../web')
const TOKEN_LOGOS_DIR = path.join(WEB_DATA_DIR, 'token-logos')

/**
 * chainId -> Uniswap assets repo 网络名称
 * ✅ 与前端 packages/uniswap/src/features/chains/chainInfo.ts assetRepoNetworkName 完全一致
 */
const CHAIN_ID_TO_ASSET_REPO_NETWORK: Record<number, string> = {
  1: 'ethereum',
  137: 'polygon',
  42161: 'arbitrum',
  10: 'optimism',
  8453: 'base',
  56: 'smartchain',
  43114: 'avalanchec',
  42220: 'celo',
  81457: 'blast',
  7777777: 'zora',
  324: 'zksync',
  130: 'unichain',
  480: 'worldcoin',
  1868: 'soneium',
  101: 'solana', // Solana mainnet（与 chainAddresses/chainInfo 一致）
  // 测试网
  5: 'ethereum',
  11155111: 'ethereum',
  421614: 'arbitrum',
  84532: 'base',
  196: 'ethereum',  // Unichain Sepolia (AstrochainSepolia)，assetRepoNetworkName 为 undefined
  1301: 'ethereum', // Monad Testnet，assetRepoNetworkName 为 undefined
}

function isCeloChain(chainId: number): boolean {
  return chainId === 42220
}

/** Celo 原生代币 wrapped 地址（与前端 nativeOnChain(chainId).wrapped.address 一致） */
const CELO_WRAPPED_NATIVE = '0x471ece3750da237f93b8e339c536989b8978a438'

/** CELO logo URL（与前端 CELO_LOGO 对应的可访问 URL） */
const CELO_LOGO_URL = 'https://assets.coingecko.com/coins/images/11090/large/InjXBNx9_400x400.jpg'

/** ETH logo URL（默认原生代币 logo） */
const ETH_LOGO_URL = 'https://assets.coingecko.com/coins/images/279/large/ethereum.png'

/**
 * 获取链原生代币 logo URL（与 getTokenProject.getNativeTokenLogo 一致，此处复用映射）
 */
function getNativeLogoUrlForChain(chainId: number): string {
  const nativeLogos: Record<number, string> = {
    1: ETH_LOGO_URL,
    137: 'https://assets.coingecko.com/coins/images/4713/large/matic-token-icon.png',
    42161: ETH_LOGO_URL,
    10: ETH_LOGO_URL,
    8453: ETH_LOGO_URL,
    56: 'https://assets.coingecko.com/coins/images/825/large/bnb-icon2_2x.png',
    43114: 'https://assets.coingecko.com/coins/images/12559/large/avalanche-avax-logo.png',
    42220: CELO_LOGO_URL,
    81457: ETH_LOGO_URL,
    7777777: ETH_LOGO_URL,
    324: ETH_LOGO_URL,
    130: ETH_LOGO_URL,
    480: ETH_LOGO_URL,
    1868: ETH_LOGO_URL,
    5: ETH_LOGO_URL,
    11155111: ETH_LOGO_URL,
    421614: ETH_LOGO_URL,
    84532: ETH_LOGO_URL,
    196: ETH_LOGO_URL,
    1301: ETH_LOGO_URL,
    101: 'https://assets.coingecko.com/coins/images/4128/large/solana.png',
  }
  return nativeLogos[chainId] ?? ETH_LOGO_URL
}

/**
 * 检查本地 token-logos 目录是否存在指定文件，若存在返回 /web/token-logos/ 路径
 */
function getLocalLogoWebPath(chainId: number, address: string): string | null {
  const chain = getChainFromChainId(chainId)
  if (!chain) return null

  const localPath = getLocalLogoPath(chain, address)
  if (!localPath || !fs.existsSync(localPath)) return null

  const fileName = path.basename(localPath)
  return `/web/token-logos/${fileName}`
}

/**
 * 对于原生代币，尝试所有地址变体和 chainId_native.png
 * ✅ 统一使用 AddressValidator.getNativeVariants（含 DEFAULT_NATIVE_ADDRESS/0x0000/链特定地址/wrapped 等）
 */
function getLocalLogoForNative(chainId: number): string | null {
  const chain = getChainFromChainId(chainId)
  if (!chain) return null
  const variants = AddressValidator.getNativeVariants(chain)
  for (const variant of variants) {
    const webPath = getLocalLogoWebPath(chainId, variant)
    if (webPath) return webPath
  }
  const nativeFile = path.join(TOKEN_LOGOS_DIR, `${chainId}_native.png`)
  if (fs.existsSync(nativeFile)) {
    return `/web/token-logos/${chainId}_native.png`
  }
  return null
}

/**
 * 获取 Token Logo URL，与前端 getInitialLogoUrl 逻辑完全一致
 * ✅ 先解析为 Currency，再按 isNativeCurrency / isToken 精准分支
 *
 * @param chainId - 链 ID
 * @param address - Token 地址（空/DEFAULT_NATIVE_ADDRESS/0x0000 等表示原生代币）
 * @param backupLogoUrl - 备用 logo URL（来自 token 数据：project.logoUrl / logoURI）
 * @returns logo URL 字符串，或 null
 */
export function getLogoUrlForToken(
  chainId: number,
  address: Maybe<string>,
  backupLogoUrl?: string | null
): string | null {
  const currency = currencyFromChainIdAndAddress(chainId, address ?? undefined)

  // 1. Celo 包装原生代币特殊处理（Token 类型且 address 为 CELO wrapped）
  if (currency && isToken(currency) && chainId && isCeloChain(chainId) && currency.address?.toLowerCase() === CELO_WRAPPED_NATIVE) {
    const localPath = getLocalLogoWebPath(chainId, CELO_WRAPPED_NATIVE)
    if (localPath) return getAbsoluteLogoUrl(localPath) ?? localPath
    return CELO_LOGO_URL
  }

  // 2. 原生代币（Currency 为 Ether/NativeCurrency）
  if (currency && isNativeCurrency(currency)) {
    if (chainId) {
      const localPath = getLocalLogoForNative(chainId)
      if (localPath) return getAbsoluteLogoUrl(localPath) ?? localPath
      return getNativeLogoUrlForChain(chainId)
    }
    return ETH_LOGO_URL
  }

  // 3. 非原生代币（Currency 为 Token，或未解析到时按 address 查）
  const lowerAddress = currency && isToken(currency) ? currency.address.toLowerCase() : (address ? address.toLowerCase() : '')
  if (chainId && lowerAddress) {
    const localPath = getLocalLogoWebPath(chainId, lowerAddress)
    if (localPath) return getAbsoluteLogoUrl(localPath) ?? localPath

    if (backupLogoUrl) {
      return backupLogoUrl.startsWith('/') ? (getAbsoluteLogoUrl(backupLogoUrl) ?? backupLogoUrl) : backupLogoUrl
    }

    const networkName = CHAIN_ID_TO_ASSET_REPO_NETWORK[chainId] ?? 'ethereum'
    return `https://raw.githubusercontent.com/Uniswap/assets/master/blockchains/${networkName}/assets/${lowerAddress}/logo.png`
  }

  if (backupLogoUrl) {
    return backupLogoUrl.startsWith('/') ? (getAbsoluteLogoUrl(backupLogoUrl) ?? backupLogoUrl) : backupLogoUrl
  }

  return null
}
