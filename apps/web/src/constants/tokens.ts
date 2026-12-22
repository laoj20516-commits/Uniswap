import { getLogger } from 'utilities/src/logger/logger'
import { Address, getAddress, isAddress } from 'viem'

/**
 * 网络信息类型
 */
export interface NetworkInfo {
  /** 链ID */
  chainId: number
  /** 网络名称 */
  name: string
  /** 网络简称 */
  shortName: string
  /** 网络类型 */
  type: 'mainnet' | 'testnet' | 'localnet'
  /** 网络图标 */
  iconUrl?: string
  /** 本地货币代号 */
  nativeCurrency: {
    name: string
    symbol: string
    decimals: number
  }
}

/**
 * 代币网络映射类型
 * 键为链ID，值为代币合约地址
 */
export type TokenAddressMap = {
  [chainId: number]: Address
}

/**
 * 代币信息类型
 */
export interface I18nName {
  en: string
  zh?: string
  ja?: string
  ko?: string
  [key: string]: string | undefined
}

export interface TokenInfo {
  /** 代币符号 */
  symbol: string
  /** 代币名称，多语言 */
  name: I18nName
  /** 代币小数位数 */
  decimals: number
  /** 代币Logo URL */
  logoURI?: string
  /** 代币地址映射(链ID -> 地址) */
  addresses: TokenAddressMap
  /** 是否为稳定币 */
  isStablecoin?: boolean
  /** 是否为测试网代币 */
  isTestnet?: boolean
  /** 代币优先级（在列表中的排序） */
  priority?: number
  /** 是否已验证（是否为可信代币） */
  verified?: boolean
  /** 是否支持 permit2 授权 */
  permit2?: boolean
  /** 业务标签，如 stablecoin/bluechip 等 */
  tags?: string[]
  /** 风险分级 */
  riskLevel?: string
}

/**
 * 支持的网络列表
 */
export const SUPPORTED_NETWORKS: NetworkInfo[] = [
  {
    chainId: 1,
    name: 'Ethereum Mainnet',
    shortName: 'Ethereum',
    type: 'mainnet',
    iconUrl:
      'https://ethereum.org/static/6b935ac0e6194247347855dc3d328e83/6ed5f/eth-diamond-black.webp',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  {
    chainId: 137,
    name: 'Polygon Mainnet',
    shortName: 'Polygon',
    type: 'mainnet',
    iconUrl: 'https://polygon.technology/favicon.png',
    nativeCurrency: {
      name: 'MATIC',
      symbol: 'MATIC',
      decimals: 18,
    },
  },
  {
    chainId: 10,
    name: 'Optimism Mainnet',
    shortName: 'Optimism',
    type: 'mainnet',
    iconUrl: 'https://optimism.io/favicon.ico',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  {
    chainId: 42161,
    name: 'Arbitrum One',
    shortName: 'Arbitrum',
    type: 'mainnet',
    iconUrl: 'https://arbitrum.io/favicon.ico',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  {
    chainId: 8453,
    name: 'Base',
    shortName: 'Base',
    type: 'mainnet',
    iconUrl: 'https://base.org/favicon.ico',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
  {
    chainId: 11155111,
    name: 'Sepolia Testnet',
    shortName: 'Sepolia',
    type: 'testnet',
    iconUrl:
      'https://ethereum.org/static/6b935ac0e6194247347855dc3d328e83/6ed5f/eth-diamond-black.webp',
    nativeCurrency: {
      name: 'Ether',
      symbol: 'ETH',
      decimals: 18,
    },
  },
]

/**
 * 主要稳定币列表
 */
export const STABLECOINS: TokenInfo[] = [
  {
    symbol: 'USDC',
    name: { en: 'USD Coin', zh: '美元稳定币', ja: 'ユーエスディーコイン', ko: '유에스디코인' },
    decimals: 6,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
    addresses: {
      1: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', // Ethereum
      137: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174', // Polygon
      10: '0x7F5c764cBc14f9669B88837ca1490cCa17c31607', // Optimism
      42161: '0xFF970A61A04b1cA14834A43f5dE4533eBDDB5CC8', // Arbitrum
      8453: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', // Base
      // Align with `USDC_AVALANCHE` in packages/uniswap (native USDC, not USDC.e bridged).
      43114: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', // Avalanche
    },
    isStablecoin: true,
    priority: 1,
    verified: true,
  },
  {
    symbol: 'USDT',
    name: { en: 'Tether USD', zh: '泰达币', ja: 'テザー' },
    decimals: 6,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xdAC17F958D2ee523a2206206994597C13D831ec7/logo.png',
    addresses: {
      1: '0xdAC17F958D2ee523a2206206994597C13D831ec7', // Ethereum
      137: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', // Polygon
      42161: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9', // Arbitrum
      8453: '0xd9aAEc86B65D86f6A7B5B1b0c42FFA531710b6CA', // Base
    },
    isStablecoin: true,
    priority: 2,
    verified: true,
  },
  {
    symbol: 'DAI',
    name: { en: 'Dai Stablecoin', zh: 'Dai 稳定币', ja: 'ダイ' },
    decimals: 18,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png',
    addresses: {
      1: '0x6B175474E89094C44Da98b954EedeAC495271d0F', // Ethereum
      137: '0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063', // Polygon
      10: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', // Optimism
      42161: '0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1', // Arbitrum
      8453: '0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb', // Base
    },
    isStablecoin: true,
    priority: 3,
    verified: true,
  },
]

/**
 * 常用主流代币列表
 */
export const POPULAR_TOKENS: TokenInfo[] = [
  {
    symbol: 'WETH',
    name: { en: 'Wrapped Ether', zh: 'Wrapped Ether', ja: 'ラップドエセット', ko: '랩드이셉트' },
    decimals: 18,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2/logo.png',
    addresses: {
      1: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', // Ethereum
      137: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619', // Polygon
      10: '0x4200000000000000000000000000000000000006', // Optimism
      42161: '0x82aF49447D8a07e3bd95BD0d56f35241523fBab1', // Arbitrum
      8453: '0x4200000000000000000000000000000000000006', // Base
    },
    priority: 4,
    verified: true,
  },
  {
    symbol: 'WBTC',
    name: {
      en: 'Wrapped Bitcoin',
      zh: 'Wrapped Bitcoin',
      ja: 'ラップドビットコイン',
      ko: '랩드비트코인',
    },
    decimals: 8,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/logo.png',
    addresses: {
      1: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', // Ethereum
      137: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', // Polygon
      10: '0x68f180fcCe6836688e9084f035309E29Bf0A2095', // Optimism
      42161: '0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f', // Arbitrum
      8453: '0x77852614a2ff43dA832c536F847df0DAFd627708', // Base
    },
    priority: 5,
    verified: true,
  },
  {
    symbol: 'UNI',
    name: { en: 'Uniswap', zh: 'Uniswap', ja: 'ユニスワップ', ko: '유니스왑' },
    decimals: 18,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984/logo.png',
    addresses: {
      1: '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984', // Ethereum
      137: '0xb33EaAd8d922B1083446DC23f610c2567fB5180f', // Polygon
      10: '0x6fd9d7AD17242c41f7131d257212c54A0e816691', // Optimism
      42161: '0xFa7F8980b0f1E64A2062791cc3b0871572f1F7f0', // Arbitrum
    },
    priority: 6,
    verified: true,
  },
]

/**
 * 测试网代币列表
 */
export const TESTNET_TOKENS: TokenInfo[] = [
  {
    symbol: 'USDC',
    name: {
      en: 'USD Coin (Testnet)',
      zh: 'USD Coin (Testnet)',
      ja: 'ユダコイン（テストネット）',
      ko: '유니스코인(테스트넷)',
    },
    decimals: 6,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png',
    addresses: {
      11155111: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238', // Sepolia
    },
    isStablecoin: true,
    isTestnet: true,
    verified: true,
  },
  {
    symbol: 'DAI',
    name: {
      en: 'Dai Stablecoin (Testnet)',
      zh: 'Dai Stablecoin (Testnet)',
      ja: 'ダイステーブルコイン（テストネット）',
      ko: '대이스테이블코인(테스트넷)',
    },
    decimals: 18,
    logoURI:
      'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/assets/0x6B175474E89094C44Da98b954EedeAC495271d0F/logo.png',
    addresses: {
      11155111: '0x3e622317f8C93f7328350cF0B56d9eD4C620C5d6', // Sepolia
    },
    isStablecoin: true,
    isTestnet: true,
    verified: true,
  },
]

/**
 * 返回所有支持的链ID列表
 *
 * @returns 链ID数组
 */
export function getSupportedChainIds(): number[] {
  return SUPPORTED_NETWORKS.map((network) => network.chainId)
}

/**
 * 根据链ID获取网络信息
 *
 * @param chainId 链ID
 * @returns 网络信息或undefined
 */
export function getNetworkInfo(chainId: number): NetworkInfo | undefined {
  return SUPPORTED_NETWORKS.find((network) => network.chainId === chainId)
}

/**
 * 检查链ID是否为测试网
 *
 * @param chainId 链ID
 * @returns 是否为测试网
 */
export function isTestnet(chainId: number): boolean {
  const network = getNetworkInfo(chainId)
  return network?.type === 'testnet' || false
}

/**
 * 获取所有代币列表，包括主网和测试网（可选）
 *
 * @param includeTestnets 是否包含测试网代币
 * @returns 所有代币信息数组
 */
export function getAllTokens(includeTestnets: boolean = false): TokenInfo[] {
  const mainnetTokens = [...STABLECOINS, ...POPULAR_TOKENS]

  if (includeTestnets) {
    return [...mainnetTokens, ...TESTNET_TOKENS]
  }

  return mainnetTokens
}

/**
 * 获取代币在特定链上的地址
 *
 * @param symbol 代币符号
 * @param chainId 链ID
 * @returns 代币地址或undefined
 */
export function getTokenAddress(symbol: string, chainId: number): Address | undefined {
  const normalizedSymbol = symbol.toUpperCase()
  const includeTestnets = isTestnet(chainId)
  const allTokens = getAllTokens(includeTestnets)

  // 查找匹配的代币
  const token = allTokens.find((t) => t.symbol.toUpperCase() === normalizedSymbol)

  // 返回该链上的地址
  if (token?.addresses[chainId]) {
    // 确保返回格式化后的地址（符合EIP-55校验）
    const address = token.addresses[chainId]
    if (address) {
      return getAddress(address)
    }
  }

  return undefined
}

/**
 * 获取指定链上支持的所有代币
 *
 * @param chainId 链ID
 * @param options 筛选选项
 * @returns 代币信息数组
 */
export function getSupportedTokensForChain(
  chainId: number,
  options: {
    onlyStablecoins?: boolean
    onlyVerified?: boolean
    sortByPriority?: boolean
    onlyPermit2?: boolean
  } = {},
): TokenInfo[] {
  const isTestnetChain = isTestnet(chainId)
  const allTokens = isTestnetChain
    ? [...STABLECOINS, ...POPULAR_TOKENS, ...TESTNET_TOKENS]
    : [...STABLECOINS, ...POPULAR_TOKENS]

  // 筛选该链上支持的代币
  let filteredTokens = allTokens.filter((token) => {
    // 基本筛选：代币必须在该链上有地址
    const hasAddressOnChain = !!token.addresses[chainId]

    // 测试网筛选：如果是测试网，允许测试网代币；如果是主网，排除测试网代币
    const matchesNetworkType = isTestnetChain ? true : !token.isTestnet

    // 稳定币筛选：如果只要稳定币，排除非稳定币
    const matchesStablecoinFilter = options.onlyStablecoins ? !!token.isStablecoin : true

    // 验证筛选：如果只要已验证代币，排除未验证代币
    const matchesVerifiedFilter = options.onlyVerified ? !!token.verified : true

    // 授权筛选：如果只要 permit2 支持的代币，排除非 permit2 支持的代币
    const matchesPermit2Filter = options.onlyPermit2 ? !!token.permit2 : true

    return (
      hasAddressOnChain &&
      matchesNetworkType &&
      matchesStablecoinFilter &&
      matchesVerifiedFilter &&
      matchesPermit2Filter
    )
  })

  // 按优先级排序
  if (options.sortByPriority) {
    filteredTokens = filteredTokens.sort((a, b) => {
      const priorityA = a.priority || 99
      const priorityB = b.priority || 99
      return priorityA - priorityB
    })
  }

  return filteredTokens
}

/**
 * 根据代币地址获取代币信息
 *
 * @param address 代币地址
 * @param chainId 链ID
 * @returns 代币信息或undefined
 */
export function getTokenByAddress(address: string, chainId: number): TokenInfo | undefined {
  if (!address || !isAddress(address)) {
    return undefined
  }

  try {
    // 规范化地址格式（符合EIP-55校验）
    const normalizedAddress = getAddress(address)

    // 获取所有代币（包括测试网代币，如果当前是测试网）
    const isTestnetChain = isTestnet(chainId)
    const allTokens = getAllTokens(isTestnetChain)

    return allTokens.find((token) => {
      const tokenAddress = token.addresses[chainId]
      return tokenAddress && getAddress(tokenAddress) === normalizedAddress
    })
  } catch (error) {
    getLogger().debug('tokens', 'getTokenByAddress', '获取代币信息失败:', error)
    return undefined
  }
}

/**
 * 检查链ID是否为支持的网络
 *
 * @param chainId 链ID
 * @param options 筛选选项
 * @returns 是否支持
 */
export function isSupportedChain(
  chainId: number | undefined,
  options: { includeTestnets?: boolean } = { includeTestnets: true },
): boolean {
  if (!chainId) {
    return false
  }

  const supportedChains = SUPPORTED_NETWORKS.filter(
    (network) => options.includeTestnets || network.type === 'mainnet',
  ).map((network) => network.chainId)

  return supportedChains.includes(chainId)
}

/**
 * 获取代币格式化后的价值（添加符号和小数位）
 *
 * @param amount 代币数量（原始值）
 * @param tokenInfo 代币信息
 * @param options 格式化选项
 * @returns 格式化后的字符串
 */
export function formatTokenAmount(
  amount: bigint,
  tokenInfo: TokenInfo,
  options: {
    includeSymbol?: boolean
    decimals?: number
    abbreviate?: boolean
  } = {},
): string {
  const decimals = options.decimals ?? tokenInfo.decimals
  const includeSymbol = options.includeSymbol ?? true
  const abbreviate = options.abbreviate ?? false

  // 转换为带小数点的数字
  const divisor = BigInt(Math.pow(10, tokenInfo.decimals))
  const integerPart = amount / divisor
  const fractionalPart = amount % divisor

  // 构建小数部分字符串（补零）
  let fractionalStr = fractionalPart.toString().padStart(tokenInfo.decimals, '0')

  // 根据指定的小数位数截断
  fractionalStr = fractionalStr.slice(0, decimals)

  // 移除尾部的0
  fractionalStr = fractionalStr.replace(/0+$/, '')

  // 构建完整数字
  let result = integerPart.toString()
  if (fractionalStr) {
    result += '.' + fractionalStr
  }

  // 如果需要缩写大数
  if (abbreviate && integerPart > BigInt(1000)) {
    if (integerPart >= BigInt(1000000000)) {
      result = `${(Number(integerPart) / 1000000000).toFixed(1)}B`
    } else if (integerPart >= BigInt(1000000)) {
      result = `${(Number(integerPart) / 1000000).toFixed(1)}M`
    } else if (integerPart >= BigInt(1000)) {
      result = `${(Number(integerPart) / 1000).toFixed(1)}K`
    }
  }

  // 添加代币符号
  if (includeSymbol) {
    result = `${result} ${tokenInfo.symbol}`
  }

  return result
}

/**
 * 获取可用的稳定币（指定链上）
 *
 * @param chainId 链ID
 * @returns 稳定币信息数组
 */
export function getAvailableStablecoins(chainId: number): TokenInfo[] {
  return getSupportedTokensForChain(chainId, { onlyStablecoins: true })
}

/**
 * 检查代币是否在特定链上支持
 *
 * @param symbol 代币符号
 * @param chainId 链ID
 * @returns 是否支持
 */
export function isTokenSupportedOnChain(symbol: string, chainId: number): boolean {
  return !!getTokenAddress(symbol, chainId)
}

// 本地兜底 Token 列表，如接口不可用自动 fallback
export const DEFAULT_TOKENS: TokenInfo[] = [
  {
    symbol: 'USDC',
    name: { en: 'USD Coin', zh: '美元稳定币', ja: 'ユーエスディーコイン', ko: '유에스디코인' },
    decimals: 6,
    logoURI: 'https://cryptologos.cc/logos/usd-coin-usdc-logo.png',
    addresses: { 1: getAddress('0xA0b86991c6218b36c1d19d4a2e9eb0ce3606eb48') },
    permit2: true,
    isStablecoin: true,
    priority: 1,
    verified: true,
    tags: ['bluechip', 'stablecoin'],
    riskLevel: 'low',
  },
  {
    symbol: 'USDT',
    name: { en: 'Tether USD', zh: '泰达币', ja: 'テザー' },
    decimals: 6,
    logoURI: 'https://cryptologos.cc/logos/tether-usdt-logo.png',
    addresses: { 1: getAddress('0xdAC17F958D2ee523a2206206994597C13D831ec7') },
    permit2: true,
    isStablecoin: true,
    priority: 2,
    verified: true,
    tags: ['stablecoin'],
    riskLevel: 'low',
  },
  {
    symbol: 'DAI',
    name: { en: 'Dai Stablecoin', zh: 'Dai 稳定币', ja: 'ダイ' },
    decimals: 18,
    logoURI: 'https://cryptologos.cc/logos/multi-collateral-dai-dai-logo.png',
    addresses: { 1: getAddress('0x6B175474E89094C44Da98b954EedeAC495271d0F') },
    permit2: true,
    priority: 3,
    verified: true,
    tags: ['stablecoin'],
    riskLevel: 'low',
  },
]

/**
 * 自动适配 TokenInfo logoURI: 优先本地 public/token-logos/{symbol-lower}-logo.png；如无再用远程地址
 * 建议所有 TokenInfo 都只维护 symbol/其它字段，logoURI 不必每次写全，业务调用统一用 getLogoURI，即可支持批量脚本拷贝命名
 */
export function getLogoURI(token: TokenInfo): string {
  // 默认本地图片路径规则
  const localLogo = `/token-logos/${token.symbol.toLowerCase()}-logo.png`
  // 如果 token.logoURI 本身为本地路径直接取（兼容迁移历史）
  if (token.logoURI?.startsWith('/')) {
    return token.logoURI
  }
  // 否则优先本地命名
  return localLogo
}

// 用法举例（ConnectWallet/渲染 TokenInfo 时）：
// <img src={getLogoURI(token)} alt={token.name[lang] || token.name.en} ... />

// 可选批处理脚本（node环境 or 项目shell阶段用）:
// 假设所有 logo 文件保持 {symbol-lower}-logo.png 命名，并批量放到 public/token-logos 下。
// const fs = require('fs');
// tokens.forEach(token => {
//   const expected = `/token-logos/${token.symbol.toLowerCase()}-logo.png`;
//   if (!fs.existsSync(`./public${expected}`)) {
//     getLogger().debug(`${expected} 缺失, 手动补充该 logo！`);
//   }
// });

// eslint-disable-next-line no-restricted-syntax
export const NATIVE_CHAIN_ID = 'NATIVE'
/** OG / shared-cloud path segment for native tokens (matches `DEFAULT_NATIVE_ADDRESS`). */
export { DEFAULT_NATIVE_ADDRESS as DEFAULT_NATIVE_PLACEHOLDER_ADDRESS } from 'uniswap/src/features/chains/nativeAddress'
export const UNKNOWN_TOKEN_SYMBOL = 'UNKNOWN'
