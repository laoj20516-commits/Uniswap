import axios from 'axios';

const GRAPHQL_ENDPOINT = process.env.REACT_APP_UNISWAP_BASE_API_URL || 'https://interface.gateway.uniswap.org/v1/graphql';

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

// GraphQL 查询
const V3_POOL_QUERY = `
  query V3Pool($chain: Chain!, $address: String!) {
    v3Pool(chain: $chain, address: $address) {
      id
      token0 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      token1 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      feeTier
      protocolVersion
    }
  }
`;

const V2_PAIR_QUERY = `
  query V2Pair($chain: Chain!, $address: String!) {
    v2Pair(chain: $chain, address: $address) {
      id
      token0 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      token1 {
        id
        symbol
        name
        project {
          logoUrl
        }
      }
      protocolVersion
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
    const response = await axios.get(imageUrl, {
      timeout: 5000,
      responseType: 'arraybuffer',
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
      }
    });

    // 如果成功，返回原始 URL
    return imageUrl;
  } catch (error) {
    console.log(`[FALLBACK] Failed to fetch image from ${imageUrl}, trying GitHub fallback`);

    try {
      // 兜底线路：从 GitHub 获取
      const githubUrl = `https://raw.githubusercontent.com/Uniswap/interface/main/public/img/token/${fallbackPath}`;
      const fallbackResponse = await axios.get(githubUrl, {
        timeout: 5000,
        responseType: 'arraybuffer',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
        }
      });

      console.log(`[FALLBACK] Successfully fetched from GitHub: ${githubUrl}`);
      return githubUrl;
    } catch (fallbackError) {
      console.error(`[FALLBACK] GitHub fallback also failed for ${fallbackPath}:`, fallbackError);
      return undefined;
    }
  }
}

export async function getPool(networkName: string, poolAddress: string, url: string) {
  try {
    const origin = new URL(url).origin;
    const image = origin + '/api/image/pools/' + networkName + '/' + poolAddress;
    const uppercaseNetworkName = networkName.toUpperCase();
    const apiKey = getApiKey();

    // 先查询 V3 Pool
    let v3Data = null;
    try {
      const headers: any = {
        'Content-Type': 'application/json',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
      };

      // 只有在有 API Key 时才添加
      if (apiKey) {
        headers['x-api-key'] = apiKey;
      }

      const v3Response = await axios.post(GRAPHQL_ENDPOINT, {
        query: V3_POOL_QUERY,
        variables: {
          chain: uppercaseNetworkName,
          address: poolAddress,
        },
      }, {
        headers,
        timeout: 5000,
      });
      v3Data = v3Response.data?.data?.v3Pool;
    } catch (error) {
      console.log('V3 Pool query failed, trying V2...');
    }

    // 如果 V3 没有数据，查询 V2 Pair
    let v2Data = null;
    if (!v3Data) {
      try {
        const headers: any = {
          'Content-Type': 'application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
        };

        if (apiKey) {
          headers['x-api-key'] = apiKey;
        }

        const v2Response = await axios.post(GRAPHQL_ENDPOINT, {
          query: V2_PAIR_QUERY,
          variables: {
            chain: uppercaseNetworkName,
            address: poolAddress,
          },
        }, {
          headers,
          timeout: 5000,
        });
        v2Data = v2Response.data?.data?.v2Pair;
      } catch (error) {
        console.log('V2 Pair query failed');
      }
    }

    const data = v3Data || v2Data;
    if (!data) {
      return undefined;
    }

    // 获取 token 图标，带兜底
    const token0Image = await getImageWithFallback(
      data.token0?.project?.logoUrl,
      `tokens/${uppercaseNetworkName}/${data.token0?.id}.png`
    );

    const token1Image = await getImageWithFallback(
      data.token1?.project?.logoUrl,
      `tokens/${uppercaseNetworkName}/${data.token1?.id}.png`
    );

    const feeTier = v3Data ? `${(v3Data.feeTier ?? 3000) / 10_000}%` : '0.3%';
    const protocolVersion = data.protocolVersion;
    const token0 = data?.token0;
    const token1 = data?.token1;
    const name = `${token0?.symbol}/${token1?.symbol}`;
    const title = `${name} on Uniswap`;

    const formattedAsset = {
      title,
      image,
      url,
      name,
      poolData: {
        token0Symbol: token0?.symbol,
        token1Symbol: token1?.symbol,
        feeTier,
        protocolVersion,
        token0Image,
        token1Image,
      },
    };

    return formattedAsset;
  } catch (error) {
    console.error('Error fetching pool data:', error);
    return undefined;
  }
}
