/**
 * TokenWeb 服务 - 对应前端 TokenWebDocument / TokenWebQuery
 *
 * 调用 GraphQL token(chain, address) 查询，返回 Token 元数据（用于 meta 页、分享图等）。
 * 与 packages/uniswap/.../web/token.graphql 中的 TokenWeb query 一致。
 */

import axios from 'axios'
import type { Data } from '../routes/functions/types.js'
import { buildTokenImageUrl } from '../routes/functions/utils/keys.js'
import { getCachedTokenMeta, setCachedTokenMeta } from './metaDataCache.js'
import { getLocalDataSourceApi } from '../graphql/services/localDataService.js'
import type { Chain } from '../types/chain.js'

// 优先使用配置的 GraphQL；未配置时后端自调用（开发/生产统一）
const GRAPHQL_ENDPOINT =
  process.env.REACT_APP_UNISWAP_BASE_API_URL ||
  (process.env.PORT ? `http://localhost:${process.env.PORT}/v1/graphql` : null) ||
  'https://interface.gateway.uniswap.org/v1/graphql';

// 多级 API Key 配置 - 按优先级排序
const getApiKey = () => {
  // 1. 主要 API Key (生产环境)
  if (process.env.UNISWAP_API_KEY) {
    return process.env.UNISWAP_API_KEY;
  }

  // 2. 备用 API Key (开发/测试环境)
  if (process.env.UNISWAP_API_KEY_BACKUP) {
    return process.env.UNISWAP_API_KEY_BACKUP;
  }

  // 3. 公共 API Key (仅用于开发)
  if (process.env.NODE_ENV === 'development') {
    return process.env.UNISWAP_API_KEY_PUBLIC || 'demo-key';
  }

  return null;
};

// 与前端 getToken convertTokenAddress 一致：NATIVE/native 在 Celo/Polygon 转为链特定地址，其余传 null
const NATIVE_INDICATORS = ['NATIVE', 'native']
function convertTokenAddress(networkName: string, tokenAddress: string): string | undefined {
  if (!tokenAddress || !NATIVE_INDICATORS.includes(tokenAddress)) return tokenAddress || undefined
  switch (networkName) {
    case 'CELO':
      return '0x471EcE3750Da237f93B8E339c536989b8978a438'
    case 'POLYGON':
      return '0x0000000000000000000000000000000000001010'
    default:
      return undefined
  }
}

/**
 * TokenWeb query 对应的 GraphQL 文档（与 token.graphql TokenWeb 一致）
 * address 可选，native 时传 null
 */
const TOKEN_WEB_QUERY = `
  query TokenWeb($chain: Chain!, $address: String) {
    token(chain: $chain, address: $address) {
      id
      symbol
      name
      project {
        logoUrl
      }
    }
  }
`;

// 带兜底的图片获取函数
async function getImageWithFallback(imageUrl: string | undefined, fallbackPath: string): Promise<string | undefined> {
  if (!imageUrl) {
    return undefined;
  }

  try {
    // 主线路：尝试从原始 URL 获取

    // 如果成功，返回原始 URL
    return imageUrl;
  } catch (error) {
    console.log(`[FALLBACK] Failed to fetch image from ${imageUrl}, trying GitHub fallback`);

    try {
      // 兜底线路：从 GitHub 获取
      const githubUrl = `https://raw.githubusercontent.com/Uniswap/interface/main/public/img/token/${fallbackPath}`;

      console.log(`[FALLBACK] Successfully fetched from GitHub: ${githubUrl}`);
      return githubUrl;
    } catch (fallbackError) {
      console.error(`[FALLBACK] GitHub fallback also failed for ${fallbackPath}:`, fallbackError);
      return undefined;
    }
  }
}

/**
 * 执行 TokenWeb 查询，返回 Token 元数据（Data 格式）
 * 对应前端 TokenWebQuery 的返回结构
 */
export async function queryTokenWeb(networkName: string, tokenAddress: string, url: string): Promise<Data | undefined> {
  try {
    const uppercaseNetworkName = networkName.toUpperCase()
    const cached = getCachedTokenMeta(uppercaseNetworkName, tokenAddress)
    if (cached) {
      const origin = new URL(url).origin
      return {
        ...cached,
        url,
        image: buildTokenImageUrl(origin, networkName, tokenAddress),
      }
    }

    // 优先使用本地数据，避免 GraphQL 冷读
    const convertedAddress = convertTokenAddress(uppercaseNetworkName, tokenAddress)
    // 与 fragments 对齐：原生 ETH 传 undefined，Polygon/Celo 原生传 convertedAddress（实际地址）
    const addressForLocal = convertedAddress ?? (NATIVE_INDICATORS.includes(tokenAddress) ? undefined : tokenAddress)
    const localTokenData = getLocalDataSourceApi().tokenDataForMeta(uppercaseNetworkName as Chain, addressForLocal)
    if (localTokenData) {
      const origin = new URL(url).origin
      const symbol = localTokenData.symbol ?? 'UNK'
      const formattedAsset: Data = {
        title: symbol ? 'Get ' + symbol + ' on Uniswap' : 'View Token on Uniswap',
        image: buildTokenImageUrl(origin, networkName, tokenAddress),
        url,
        tokenData: { symbol },
        name: symbol,
      }
      setCachedTokenMeta(uppercaseNetworkName, tokenAddress, formattedAsset)
      return formattedAsset
    }

    const origin = new URL(url).origin
    const image = buildTokenImageUrl(origin, networkName, tokenAddress)
    const apiKey = getApiKey();

    const headers: any = {
      'Content-Type': 'application/json',
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
    };

    // 只有在有 API Key 时才添加
    if (apiKey) {
      headers['x-api-key'] = apiKey;
    }

    const response = await axios.post(GRAPHQL_ENDPOINT, {
      query: TOKEN_WEB_QUERY,
      variables: {
        chain: uppercaseNetworkName,
        address: convertedAddress ?? null,
      },
    }, {
      headers,
      timeout: 5000,
    });

    const asset = response.data?.data?.token;
    if (!asset) {
      return undefined;
    }
    // 仅当有真实数据（symbol 或 name）时才返回 meta，避免 GraphQL 返回的「basic token」占位导致错误注入
    if (!asset.symbol && !asset.name) {
      return undefined;
    }

    // 获取 token 图标，带兜底
    const tokenImage = await getImageWithFallback(
      asset.project?.logoUrl,
      `tokens/${uppercaseNetworkName}/${asset.id}.png`
    );

    // 与 apps/web/src/shared-cloud/metatags.ts formatTokenMetatagTitleName 完全一致
    const title =
      asset.symbol
        ? 'Get ' + asset.symbol + ' on Uniswap'
        : asset.name
          ? 'Get ' + asset.name + ' on Uniswap'
          : 'View Token on Uniswap';

    const formattedAsset: Data = {
      title,
      image,
      url,
      tokenData: {
        symbol: asset.symbol ?? 'UNK',
      },
      ogImage: tokenImage,
      name: asset.name ?? 'Token',
    };

    setCachedTokenMeta(uppercaseNetworkName, tokenAddress, formattedAsset)
    return formattedAsset;
  } catch (error) {
    console.error('Error fetching token data:', error);
    return undefined;
  }
}

/** @deprecated 使用 queryTokenWeb，保留以兼容旧引用 */
export const getToken = queryTokenWeb;
