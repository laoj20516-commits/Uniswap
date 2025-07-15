// server/src/config/graphql.ts
import 'dotenv/config';

export interface GraphQLConfig {
  // 主要子图 URL
  UNISWAP_V3_SUBGRAPH_URL: string;
  // TheGraph API Key
  THEGRAPH_API_KEY?: string;
  // 备用子图 URL（如果主 URL 失败）
  FALLBACK_SUBGRAPH_URL?: string;
}

// 不同链的子图配置
export const SUBGRAPH_URLS = {
  // 以太坊主网
  ethereum: {
    mainnet: 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3',
    goerli: 'https://api.thegraph.com/subgraphs/name/uniswap/uniswap-v3-goerli',
  },
  // Polygon
  polygon: {
    mainnet: 'https://api.thegraph.com/subgraphs/name/ianlapham/uniswap-v3-polygon',
  },
  // Arbitrum
  arbitrum: {
    one: 'https://api.thegraph.com/subgraphs/name/ianlapham/uniswap-arbitrum-one',
  },
  // Optimism
  optimism: {
    mainnet: 'https://api.thegraph.com/subgraphs/name/ianlapham/optimism-post-regenesis',
  },
  // Base
  base: {
    mainnet: 'https://api.thegraph.com/subgraphs/name/uniswap/base',
  },
  // 本地开发
  local: {
    local: 'http://localhost:8000/subgraphs/name/uniswap/uniswap-v3',
  },
} as const;

// 获取环境配置
export function getGraphQLConfig(): GraphQLConfig {
  const isProd = process.env.NODE_ENV === 'production';
  const isDev = process.env.NODE_ENV === 'development';
  
  // 生产环境：使用官方 Uniswap 子图或自定义生产子图
  if (isProd) {
    const productionUrl = process.env.AWS_API_ENDPOINT || 
                         process.env.UNISWAP_V3_SUBGRAPH_URL || 
                         process.env.PRODUCTION_SUBGRAPH_URL ||
                         SUBGRAPH_URLS.ethereum.mainnet;
    
    return {
      UNISWAP_V3_SUBGRAPH_URL: productionUrl,
      THEGRAPH_API_KEY: process.env.THEGRAPH_API_KEY,
      FALLBACK_SUBGRAPH_URL: SUBGRAPH_URLS.ethereum.mainnet,
    };
  }
  
  // 开发环境：优先使用本地子图，失败时回退到官方子图
  if (isDev) {
    const developmentUrl = process.env.AWS_API_ENDPOINT || 
                          process.env.UNISWAP_V3_SUBGRAPH_URL || 
                          process.env.DEVELOPMENT_SUBGRAPH_URL ||
                          SUBGRAPH_URLS.local.local;
    
    return {
      UNISWAP_V3_SUBGRAPH_URL: developmentUrl,
      THEGRAPH_API_KEY: process.env.THEGRAPH_API_KEY,
      FALLBACK_SUBGRAPH_URL: SUBGRAPH_URLS.ethereum.mainnet,
    };
  }
  
  // 默认配置（测试环境等）
  return {
    UNISWAP_V3_SUBGRAPH_URL: process.env.AWS_API_ENDPOINT || process.env.UNISWAP_V3_SUBGRAPH_URL || SUBGRAPH_URLS.ethereum.mainnet,
    THEGRAPH_API_KEY: process.env.THEGRAPH_API_KEY,
    FALLBACK_SUBGRAPH_URL: SUBGRAPH_URLS.ethereum.mainnet,
  };
}

// 验证配置
export function validateGraphQLConfig(config: GraphQLConfig): void {
  if (!config.UNISWAP_V3_SUBGRAPH_URL) {
    throw new Error('UNISWAP_V3_SUBGRAPH_URL is required');
  }
  
  // 验证 URL 格式
  try {
    new URL(config.UNISWAP_V3_SUBGRAPH_URL);
  } catch (error) {
    throw new Error(`Invalid UNISWAP_V3_SUBGRAPH_URL: ${config.UNISWAP_V3_SUBGRAPH_URL}`);
  }
}

// 获取当前配置
export const graphQLConfig = getGraphQLConfig();

// 验证并导出配置
try {
  validateGraphQLConfig(graphQLConfig);
  console.log('[GraphQL] Configuration loaded:', {
    url: graphQLConfig.UNISWAP_V3_SUBGRAPH_URL,
    hasApiKey: !!graphQLConfig.THEGRAPH_API_KEY,
    fallback: graphQLConfig.FALLBACK_SUBGRAPH_URL,
    environment: process.env.NODE_ENV,
  });
} catch (error) {
  console.error('[GraphQL] Configuration error:', error instanceof Error ? error.message : String(error));
  process.exit(1);
} 