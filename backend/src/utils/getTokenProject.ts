import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';
import { logger } from './logger.js';
import { AddressValidator, isNativeTokenAddress } from '../graphql/utils/validation.js';
import { currencyFromChainIdAndAddress, isNativeCurrency } from '../graphql/utils/currencyResolver.js';
import type { Chain } from '../types/chain.js';
import type { SafetyLevel, Image } from '../types/graphql.js';
import { ChainId } from '../types/tradingApi.js';
import { Chain as ChainEnum } from '../types/chain.js';
import { SafetyLevel as SafetyLevelEnum, GraphQLTypename } from '../types/graphql.js';
import type { LocalTokenDataSource } from '../types/dataSource.types.js';
import type { Maybe, Nullable } from '../constants/chainAddresses.js'
import { getNativeAddress } from '../constants/chainAddresses.js';
import { getLogoUrlForToken } from './getLogoUrlForToken.js'
import { getAbsoluteLogoUrl } from './logoUrl.js'

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

/** Default public IPFS HTTP gateway when IPFS_GATEWAY_URL is not set */
const DEFAULT_IPFS_GATEWAY = 'https://ipfs.io';

/**
 * Get IPFS gateway base URL from env (no trailing slash).
 * Used by ipfsToHttpUrl for converting ipfs:// URLs to HTTP.
 */
function getIpfsGatewayBaseUrl(): string {
  const url = (process.env.IPFS_GATEWAY_URL || '').trim();
  if (!url) return DEFAULT_IPFS_GATEWAY;
  return url.replace(/\/+$/, '');
}

/**
 * 将 IPFS URL 转换为 HTTP URL
 * Gateway 可通过环境变量 IPFS_GATEWAY_URL 配置（如本地 Docker IPFS: http://localhost:8080）
 */
export function ipfsToHttpUrl(ipfsUrl: string): string | null {
  if (!ipfsUrl || !ipfsUrl.startsWith('ipfs://')) {
    return null;
  }

  try {
    const match = ipfsUrl.match(/^ipfs:(\/\/)?(ipfs\/)?(.*)$/i);
    const hash = match?.[3];

    if (!hash) {
      logger.debug('ipfsToHttpUrl: Failed to extract hash from IPFS URL', { ipfsUrl });
      return null;
    }

    const base = getIpfsGatewayBaseUrl();
    return `${base}/ipfs/${hash}`;
  } catch (error) {
    logger.debug('ipfsToHttpUrl: Failed to convert IPFS URL', {
      ipfsUrl,
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

/**
 * 将图片 URL 转换为代理 URL（解决 CORS 问题）
 */
export function getProxiedImageUrl(originalUrl: Maybe<string>): Nullable<string> {
  if (!originalUrl) {
    return null;
  }

  if (originalUrl.includes('/api/image-proxy') || originalUrl.startsWith('/') || originalUrl.startsWith('data:')) {
    return originalUrl;
  }

  let urlToProxy = originalUrl;
  if (originalUrl.startsWith('ipfs://')) {
    const httpUrl = ipfsToHttpUrl(originalUrl);
    if (httpUrl) {
      urlToProxy = httpUrl;
    } else {
      return null;
    }
  }

  const encodedUrl = encodeURIComponent(urlToProxy);

  if (process.env.NODE_ENV === 'production' && process.env.DOMAIN) {
    const protocol = process.env.PROTOCOL || 'https';
    const domain = process.env.DOMAIN.replace(/^https?:\/\//, '');
    return `${protocol}://${domain}/api/image-proxy?url=${encodedUrl}`;
  }

  return `/api/image-proxy?url=${encodedUrl}`;
}

/**
 * 从代理 URL 中提取原始 URL（用于统一的缓存键）
 */
export function extractOriginalImageUrl(url: Maybe<string>): Nullable<string> {
  if (!url) {
    return null;
  }

  if (url.startsWith('/') || url.startsWith('data:')) {
    return null;
  }

  if (url.startsWith('ipfs://')) {
    const httpUrl = ipfsToHttpUrl(url);
    if (httpUrl) {
      return httpUrl;
    }
    return null;
  }

  if (url.startsWith('http://') || url.startsWith('https://')) {
    if (url.includes('/api/image-proxy')) {
      try {
        const urlObj = new URL(url);
        const encodedUrl = urlObj.searchParams.get('url');
        if (encodedUrl) {
          const decodedUrl = decodeURIComponent(encodedUrl);
          if (decodedUrl.startsWith('ipfs://')) {
            return ipfsToHttpUrl(decodedUrl);
          }
          return decodedUrl;
        }
      } catch (error) {
        logger.debug('extractOriginalImageUrl: Failed to parse proxy URL', {
          url,
          error: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    } else {
      return url;
    }
  }

  if (url.startsWith('/api/image-proxy')) {
    try {
      const fullUrl = url.startsWith('http') ? url : `https://example.com${url}`;
      const urlObj = new URL(fullUrl);
      const encodedUrl = urlObj.searchParams.get('url');
      if (encodedUrl) {
        const decodedUrl = decodeURIComponent(encodedUrl);
        if (decodedUrl.startsWith('ipfs://')) {
          return ipfsToHttpUrl(decodedUrl);
        }
        return decodedUrl;
      }
    } catch (error) {
      logger.debug('extractOriginalImageUrl: Failed to parse relative proxy URL', {
        url,
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }

  return null;
}

// Re-export SafetyLevel for convenience
export type { SafetyLevel } from '../types/graphql.js';

// Token Project 接口
/**
 * TokenProject 返回类型
 *
 * ✅ 完全匹配 GraphQL schema 中的 TokenProject 类型定义（一一对应）
 * Schema (backend/src/graphql/schema.ts:1001-1016): type TokenProject {
 *   id: ID!
 *   name: String
 *   tokens: [Token!]!
 *   description: String
 *   descriptionTranslations: DescriptionTranslations
 *   twitterName: String
 *   homepageUrl: String
 *   logoUrl: String @deprecated(reason: "use logo")
 *   logo: Image
 *   smallLogo: Image @deprecated(reason: "use logo")
 *   isSpam: Boolean
 *   spamCode: Int
 *   safetyLevel: SafetyLevel
 *   markets(currencies: [Currency!]!): [TokenProjectMarket]
 * }
 *
 * 注意：此接口用于 getTokenProject 函数的返回类型
 * - id 字段在此接口中为可选（id?: string），但在实际返回时总是存在
 * - 某些字段（如 tokens, markets, descriptionTranslations）由 Resolver 处理，不在此函数中返回
 */
export interface TokenProject {
  /** 项目的唯一标识符（必需，对应 GraphQL schema: id: ID!） */
  id?: string
  /** 项目名称（对应 GraphQL schema: name: String） */
  name?: string | null
  /** 项目描述（对应 GraphQL schema: description: String） */
  description?: string | null
  /** 项目主页 URL（对应 GraphQL schema: homepageUrl: String） */
  homepageUrl?: string | null
  /** Twitter 用户名（对应 GraphQL schema: twitterName: String） */
  twitterName?: string | null
  /** Logo URL（已废弃，对应 GraphQL schema: logoUrl: String @deprecated） */
  logoUrl?: string | null
  /** Logo 图片对象（对应 GraphQL schema: logo: Image） */
  logo: Image | null
  /** Small Logo 图片对象（已废弃，对应 GraphQL schema: smallLogo: Image @deprecated） */
  smallLogo?: Image | null
  /** 是否为垃圾代币（对应 GraphQL schema: isSpam: Boolean） */
  isSpam: boolean
  /** 垃圾代码（对应 GraphQL schema: spamCode: Int） */
  spamCode?: number | null
  /** 安全级别（对应 GraphQL schema: safetyLevel: SafetyLevel） */
  safetyLevel: SafetyLevel
  /** GraphQL 类型名称 */
  __typename?: typeof GraphQLTypename.TokenProject
  // 注意：以下字段由 Resolver 处理，不在此函数中返回：
  // - tokens: [Token!]! (由 TokenResolver.project.tokens 处理)
  // - descriptionTranslations: DescriptionTranslations (由 TokenResolver.project.descriptionTranslations 处理)
  // - markets: [TokenProjectMarket] (由 TokenResolver.project.markets 处理)
}

// 本地 token-logos 目录路径
const LOCAL_TOKEN_LOGOS_DIR = path.resolve(__dirname, '../web/token-logos');

// Map chainId to Chain enum
// ✅ 使用与 Trading API / GraphQL 一致的 chainId 数值，避免分叉
const CHAIN_ID_TO_CHAIN: Record<number, Chain> = {
  [ChainId._1]: ChainEnum.Ethereum,
  [ChainId._11155111]: ChainEnum.EthereumSepolia,
  [ChainId._137]: ChainEnum.Polygon,
  [ChainId._42161]: ChainEnum.Arbitrum,
  [ChainId._10]: ChainEnum.Optimism,
  [ChainId._8453]: ChainEnum.Base,
  [ChainId._43114]: ChainEnum.Avalanche,
  [ChainId._42220]: ChainEnum.Celo,
  [ChainId._56]: ChainEnum.Bnb,
  [ChainId._81457]: ChainEnum.Blast,
  [ChainId._7777777]: ChainEnum.Zora,
  [ChainId._324]: ChainEnum.Zksync,
  [ChainId._130]: ChainEnum.Unichain,
  [ChainId._1868]: ChainEnum.Soneium,
  [ChainId._196]: ChainEnum.AstrochainSepolia,
  [ChainId._480]: ChainEnum.Worldchain,
  [ChainId._1301]: ChainEnum.MonadTestnet,
  [ChainId._84532]: ChainEnum.BaseSepolia,
  [ChainId._101]: ChainEnum.Solana,
};

function getChainFromChainId(chainId: number): Chain | null {
  return CHAIN_ID_TO_CHAIN[chainId] || null;
}

// Lazy import to avoid circular dependencies
let getLocalTokenFn: ((chain: Chain, address?: Maybe<string>) => LocalTokenDataSource | null) | null = null;
/**
 * ✅ 导出统一的本地 token 查询函数，供其他模块使用
 * 原生时按约定调用 getLocalToken(chain)（chain-only），否则 getLocalToken(chain, address）
 */
export async function getLocalTokenFromService(chainId: number, tokenAddress?: Maybe<string>): Promise<LocalTokenDataSource | null> {
  try {
    if (!getLocalTokenFn) {
      const localDataService = await import('../graphql/services/localDataService.js');
      getLocalTokenFn = localDataService.getLocalToken;
    }

    const chain = getChainFromChainId(chainId);
    if (!chain || !getLocalTokenFn) {
      return null;
    }

    // ✅ 原生约定：isChainOnlyForLookup 或 isNativeTokenAddress → chain-only 查询
    const chainOnly =
      AddressValidator.isChainOnlyForLookup(tokenAddress) ||
      (chain && isNativeTokenAddress(tokenAddress ?? undefined, chain));
    return chainOnly ? getLocalTokenFn(chain) : getLocalTokenFn(chain, tokenAddress ?? undefined);
  } catch (error) {
    logger.debug('getTokenProject.getLocalTokenFromService: Failed to get from localDataService', {
      error: error instanceof Error ? error.message : String(error)
    });
    return null;
  }
}

/**
 * 获取原生代币的 Logo
 *
 * 🎯 为所有支持的链提供原生代币 logo
 * 确保跨链场景下每个链的原生代币都能正确显示图标
 *
 * ✅ 与以下文件保持一致：
 * - `server/src/utils/chainValidation.ts` - SUPPORTED_CHAIN_IDS
 * - `backend/src/routes/tradingApi/config/swappableTokensConfig.ts` - DEFAULT_CHAIN_NATIVE_CURRENCY_MAP
 *
 * 注意：
 * - 大多数 L2 链（Arbitrum, Optimism, Base, Blast, Zora, Zksync, Worldchain, Soneium, Unichain）使用 ETH
 * - 这些链的 ETH logo 使用标准的 Ethereum logo
 * - 前端可能会在图标上叠加链标识（如 Optimism 的 "OP" 标记）
 */
function getNativeTokenLogo(chainId: number): { logo: Image | null; safetyLevel: SafetyLevel; isSpam: boolean } | null {
  const nativeTokenLogos: Record<number, string[]> = {
    // ============================================================================
    // Mainnet Chains
    // ============================================================================
    1: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Ethereum Mainnet
    137: ['https://assets.coingecko.com/coins/images/4713/large/matic-token-icon.png'], // Polygon (MATIC)
    42161: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Arbitrum One (ETH)
    10: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Optimism (ETH)
    8453: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Base (ETH)
    56: ['https://assets.coingecko.com/coins/images/825/large/bnb-icon2_2x.png'], // BNB Chain (BNB)
    43114: ['https://assets.coingecko.com/coins/images/12559/large/avalanche-avax-logo.png'], // Avalanche (AVAX)
    42220: ['https://assets.coingecko.com/coins/images/11090/large/InjXBNx9_400x400.jpg'], // Celo (CELO)
    81457: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Blast (ETH)
    7777777: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Zora (ETH)
    324: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // zkSync Era (ETH)
    130: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Unichain (ETH)
    480: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // World Chain (ETH)
    1868: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Soneium (ETH)

    // ============================================================================
    // Testnet Chains
    // ============================================================================
    5: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Ethereum Goerli (ETH)
    11155111: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Ethereum Sepolia (ETH)
    421614: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Arbitrum Sepolia (ETH)
    84532: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Base Sepolia (ETH)
    196: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Astrochain Sepolia (ETH)
    1301: ['https://assets.coingecko.com/coins/images/279/large/ethereum.png'], // Monad Testnet (ETH)

    // ============================================================================
    // Special Cases
    // ============================================================================
    101: ['https://assets.coingecko.com/coins/images/4128/large/solana.png'], // Solana (SOL)
  };

  const logoUrls = nativeTokenLogos[chainId];
  if (!logoUrls || logoUrls.length === 0) {
    // ✅ 对于未定义的链，使用默认的 Ethereum logo（大多数 L2 链使用 ETH）
    // For undefined chains, use default Ethereum logo (most L2 chains use ETH)
    logger.debug('getNativeTokenLogo: Chain ID not found, using default Ethereum logo', { chainId });
    const defaultEthereumLogo = 'https://assets.coingecko.com/coins/images/279/large/ethereum.png'
    const proxiedUrl = getProxiedImageUrl(defaultEthereumLogo)
    const absoluteUrl = proxiedUrl ? (getAbsoluteLogoUrl(proxiedUrl) ?? proxiedUrl) : null
    return {
      logo: absoluteUrl ? {
        id: `native_${chainId}_logo`,
        url: absoluteUrl,
        __typename: GraphQLTypename.Image,
      } : null,
      safetyLevel: SafetyLevelEnum.Verified,
      isSpam: false,
    }
  }

  const originalUrl = logoUrls[0]
  const proxiedUrl = getProxiedImageUrl(originalUrl)
  const absoluteUrl = proxiedUrl ? (getAbsoluteLogoUrl(proxiedUrl) ?? proxiedUrl) : null
  return {
    logo: absoluteUrl ? {
      id: `native_${chainId}_logo`,
      url: absoluteUrl,
      __typename: GraphQLTypename.Image,
    } : null,
    safetyLevel: SafetyLevelEnum.Verified,
    isSpam: false,
  }
}

/**
 * 构建完整的 TokenProject 对象
 * 确保所有字段都与 GraphQL schema 完全一致（一一对应）
 *
 * ✅ Schema (server/src/graphql/schema.ts:1001-1016): type TokenProject {
 *   id: ID!
 *   name: String
 *   tokens: [Token!]!                    # 由 Resolver 处理，不在此函数中返回
 *   description: String
 *   descriptionTranslations: DescriptionTranslations  # 由 Resolver 处理，不在此函数中返回
 *   twitterName: String
 *   homepageUrl: String
 *   logoUrl: String @deprecated(reason: "use logo")
 *   logo: Image
 *   smallLogo: Image @deprecated(reason: "use logo")
 *   isSpam: Boolean
 *   spamCode: Int
 *   safetyLevel: SafetyLevel
 *   markets(currencies: [Currency!]!): [TokenProjectMarket]  # 由 Resolver 处理，不在此函数中返回
 * }
 */
function buildTokenProject(
  chainId: number,
  address: string,
  logoUrl: string | null,
  safetyLevel: SafetyLevel,
  isSpam: boolean,
  additionalFields?: {
    id?: string;
    name?: string | null;
    description?: string | null;
    homepageUrl?: string | null;
    twitterName?: string | null;
    spamCode?: number | null;
  }
): TokenProject {
  const projectId = additionalFields?.id || `${chainId}:${address.toLowerCase()}`

  // ✅ 所有 logo 均为可 GET 的绝对 URL，与前端 project.logo.url / project.logoUrl 一致
  const absoluteLogoUrl = logoUrl ? (getAbsoluteLogoUrl(logoUrl) ?? logoUrl) : null
  const logoImage: Image | null = absoluteLogoUrl ? {
    id: `${projectId}_logo`,
    url: absoluteLogoUrl,
    __typename: GraphQLTypename.Image,
  } : null

  // ✅ 按照 GraphQL schema 的字段顺序返回完整的 TokenProject 对象
  // Return complete TokenProject object in the same order as GraphQL schema
  return {
    // 必需字段（对应 GraphQL schema: id: ID!）
    id: projectId,

    // 可选字段（对应 GraphQL schema）
    name: additionalFields?.name ?? null,                    // name: String
    description: additionalFields?.description ?? null,      // description: String
    twitterName: additionalFields?.twitterName ?? null,       // twitterName: String
    homepageUrl: additionalFields?.homepageUrl ?? null,     // homepageUrl: String

    // Logo 相关字段（与前端一致：可访问 URL 字符串）
    logoUrl: absoluteLogoUrl ?? null,                        // logoUrl: String @deprecated
    logo: logoImage,                                         // logo: Image
    smallLogo: logoImage,                                     // smallLogo: Image @deprecated

    // 安全相关字段
    isSpam,                                                  // isSpam: Boolean
    spamCode: additionalFields?.spamCode ?? null,            // spamCode: Int
    safetyLevel,                                             // safetyLevel: SafetyLevel

    // GraphQL 类型名称
    __typename: GraphQLTypename.TokenProject,

    // 注意：以下字段由 Resolver 处理，不在此函数中返回：
    // - tokens: [Token!]! (由 TokenResolver.project.tokens 处理)
    // - descriptionTranslations: DescriptionTranslations (由 TokenResolver.project.descriptionTranslations 处理)
    // - markets(currencies: [Currency!]!): [TokenProjectMarket] (由 TokenResolver.project.markets 处理)
  };
}

/**
 * 根据 totalValueLockedUSD 和 volumeUSD 调整 token 的安全级别和 spam 状态
 */
function adjustSafetyLevelByOptions(
  project: TokenProject,
  options?: {
    totalValueLockedUSD?: string;
    volumeUSD?: string;
  }
): TokenProject {
  if (!options?.totalValueLockedUSD && !options?.volumeUSD) {
    return project;
  }

  const tvl = options.totalValueLockedUSD ? parseFloat(options.totalValueLockedUSD) : 0;
  const volume = options.volumeUSD ? parseFloat(options.volumeUSD) : 0;

  const validTvl = (!isNaN(tvl) && tvl >= 0 && isFinite(tvl)) ? tvl : 0;
  const validVolume = (!isNaN(volume) && volume >= 0 && isFinite(volume)) ? volume : 0;

  let adjustedSafetyLevel = project.safetyLevel;
  let adjustedIsSpam = project.isSpam;

  if (validTvl > 0 && validTvl < 1000 && validVolume > 0) {
    if (adjustedSafetyLevel === SafetyLevelEnum.Verified) {
      adjustedSafetyLevel = SafetyLevelEnum.MediumWarning;
    }
    if (validTvl < 100) {
      adjustedIsSpam = true;
    }
  }

  if (validTvl > 0 && validVolume > 0) {
    const volumeToTvlRatio = validVolume / validTvl;
    if (volumeToTvlRatio > 100) {
      if (adjustedSafetyLevel === SafetyLevelEnum.Verified) {
        adjustedSafetyLevel = SafetyLevelEnum.MediumWarning;
      }
    }
    if (validTvl > 0 && validTvl < 10000 && volumeToTvlRatio > 50) {
      if (adjustedSafetyLevel === SafetyLevelEnum.Verified) {
        adjustedSafetyLevel = SafetyLevelEnum.MediumWarning;
      }
    }
  }

  // ✅ 返回完整的 TokenProject 对象，只更新调整后的字段
  // Return complete TokenProject object, only updating adjusted fields
  // 确保所有字段都被保留，只更新 safetyLevel 和 isSpam
  // Ensure all fields are preserved, only update safetyLevel and isSpam
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    twitterName: project.twitterName,
    homepageUrl: project.homepageUrl,
    logoUrl: project.logoUrl,
    logo: project.logo,
    smallLogo: project.smallLogo,
    isSpam: adjustedIsSpam,              // ✅ 更新调整后的值
    spamCode: project.spamCode,
    safetyLevel: adjustedSafetyLevel,     // ✅ 更新调整后的值
    __typename: project.__typename,
  };
}

/**
 * 主函数：获取 token project（logo, safety level, spam status）
 */
export async function getTokenProject(
  chainId: number,
  address: string,
  options?: {
    totalValueLockedUSD?: string;
    volumeUSD?: string;
  }
): Promise<TokenProject> {
  // ✅ 处理无效的 chainId：使用默认的 Ethereum (1)，并根据 chain 获取原生代币地址
  if (!chainId || chainId <= 0) {
    const defaultChainId = 1; // Ethereum
    const defaultChain = ChainEnum.Ethereum;
    const defaultAddress = address || getNativeAddress(defaultChain) || getNativeAddress(defaultChain);
    logger.warn('getTokenProject: Invalid chainId', { chainId, address, usingDefault: { chainId: defaultChainId, address: defaultAddress } });
    return buildTokenProject(
      defaultChainId,
      defaultAddress,
      null,
      SafetyLevelEnum.Verified,
      false
    );
  }

  // ✅ 处理无效的 address：根据 chainId 获取对应的原生代币地址
  if (!address || typeof address !== 'string') {
    const chain = getChainFromChainId(chainId);
    // fallback should use the chain's native address, and "defaultChain" was not defined above,
    // so we should fallback to Ethereum as default
    const defaultChain = ChainEnum.Ethereum;
    const fallbackAddress = chain ? getNativeAddress(chain) : getNativeAddress(defaultChain);
    logger.warn('getTokenProject: Invalid address', { chainId, address, usingFallback: fallbackAddress });
    return buildTokenProject(
      chainId,
      fallbackAddress,
      null,
      SafetyLevelEnum.Verified,
      false
    );
  }

  const lowerAddress = address.toLowerCase();
  const chain = getChainFromChainId(chainId);

  // ✅ 优先从 localDataService 获取所有数据（包括原生代币和普通代币）
  // 原生/代币判断：getLocalTokenFromService 内部按 isChainOnlyForLookup/isNativeTokenAddress 做 chain-only 查询
  let localToken: LocalTokenDataSource | null = null;
  try {
    localToken = await getLocalTokenFromService(chainId, address);
  } catch (error) {
    // 继续后续的 fallback 逻辑
  }

  const currency = currencyFromChainIdAndAddress(chainId, address);
  const isNative = currency !== null && isNativeCurrency(currency);

  if (localToken) {
      // ✅ 使用统一 logo 解析逻辑（与前端 getInitialLogoUrl 完全一致）
      const backupLogoUrl = localToken.project?.logo?.url || localToken.project?.logoURI || localToken.logoURI || null;
      let logoUrl = getLogoUrlForToken(chainId, address, backupLogoUrl);
      if (logoUrl && !logoUrl.startsWith('/') && !logoUrl.startsWith('data:')) {
        logoUrl = getProxiedImageUrl(logoUrl) ?? logoUrl;
      }

      // ✅ 优先使用 project 中的数据，然后从 tags 推断
      const tags = (localToken as any).tags as string[] | undefined;
      const safetyLevel = localToken.project?.safetyLevel ||
        (tags?.includes('blocked') ? 'BLOCKED' :
          tags?.includes('strong-warning') ? 'STRONG_WARNING' :
            tags?.includes('medium-warning') ? 'MEDIUM_WARNING' : 'VERIFIED');

      const isSpam = localToken.project?.isSpam ??
        tags?.includes('spam') ??
        false;

      // ✅ 如果从本地数据源获取到了任何信息，直接返回完整的 TokenProject 对象
      // If we got any information from local data source, return complete TokenProject object
      const projectId = localToken.id || `${chainId}:${lowerAddress}`;
      const projectName = localToken.project?.name || localToken.name || null;
      const projectDescription = localToken.project?.description || null;
      const projectHomepageUrl = localToken.project?.homepageUrl || null;
      const projectTwitterName = localToken.project?.twitterName || null;
      const projectSpamCode = localToken.project?.spamCode ?? null;

      return adjustSafetyLevelByOptions(
        buildTokenProject(
          chainId,
          address,
          logoUrl,
          safetyLevel as SafetyLevel,
          isSpam,
          {
            id: projectId,
            name: projectName,
            description: projectDescription,
            homepageUrl: projectHomepageUrl,
            twitterName: projectTwitterName,
            spamCode: projectSpamCode,
          }
        ),
        options
      );
    }

  // ✅ 原生代币：按 sdk-core Currency 类型精准判断，使用 getNativeTokenLogo 统一返回 logo + safetyLevel + isSpam
  if (chain && isNative) {
    const nativeResult = getNativeTokenLogo(chainId)
    if (nativeResult) {
      return adjustSafetyLevelByOptions(
        buildTokenProject(
          chainId,
          address,
          nativeResult.logo?.url ?? null,
          nativeResult.safetyLevel,
          nativeResult.isSpam
        ),
        options
      )
    }
  }

  // ✅ 普通代币或原生未命中：使用统一 logo 解析（与前端 getInitialLogoUrl 一致）
  let logoUrl = getLogoUrlForToken(chainId, address, null)
  if (logoUrl && !logoUrl.startsWith('/') && !logoUrl.startsWith('data:')) {
    logoUrl = getProxiedImageUrl(logoUrl) ?? logoUrl
  }
  if (logoUrl) {
    return adjustSafetyLevelByOptions(
      buildTokenProject(chainId, address, logoUrl, SafetyLevelEnum.Verified, false),
      options
    )
  }

  // ✅ 最终兜底：如果找不到 logo，返回占位符 URL
  // Final fallback: If no logo found, return placeholder URL
  // 占位符 URL 包含链 ID 和地址信息，方便识别缺失的图片
  // Placeholder URL includes chain ID and address info for easy identification of missing images
  const placeholderUrl = generatePlaceholderLogoUrl(chainId, address, chain)

  return adjustSafetyLevelByOptions(
    buildTokenProject(chainId, address, placeholderUrl, SafetyLevelEnum.Verified, false),
    options
  );
}

/**
 * 生成占位符 logo URL
 * 当找不到实际图片时，返回一个包含链 ID 和地址信息的占位符 URL
 * 这样前端可以显示占位符，并且可以通过 URL 参数知道缺失了什么图片
 *
 * Generate placeholder logo URL
 * When no actual image is found, return a placeholder URL with chain ID and address info
 * This allows the frontend to display a placeholder and identify missing images via URL parameters
 */
function generatePlaceholderLogoUrl(chainId: number, address: string, chain: Chain | null): string | null {
  if (!address) {
    return null
  }
  // 无本地图片时返回 null（{}），不使用 empty-token.webp，避免向实际路径添加扩展名
  return null
}

/**
 * 批量获取多个 token 的 project
 */
export async function getMultipleTokenProject(
  chainId: number,
  tokenAddresses: string[],
  options?: {
    totalValueLockedUSDMap?: Map<string, string>;
    volumeUSDMap?: Map<string, string>;
  }
): Promise<Map<string, TokenProject>> {
  const results = new Map<string, TokenProject>();

  const promises = tokenAddresses.map(async (address) => {
    const totalValueLockedUSD = options?.totalValueLockedUSDMap?.get(address) || options?.totalValueLockedUSDMap?.get(address.toLowerCase());
    const volumeUSD = options?.volumeUSDMap?.get(address) || options?.volumeUSDMap?.get(address.toLowerCase());

    const project = await getTokenProject(chainId, address, {
      totalValueLockedUSD,
      volumeUSD,
    });

    results.set(address.toLowerCase(), project);
  });

  await Promise.all(promises);

  return results;
}
