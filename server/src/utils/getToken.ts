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
const TOKEN_QUERY = `
  query Token($chain: Chain!, $address: String!) {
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

export async function getToken(networkName: string, tokenAddress: string, url: string) {
  try {
    const origin = new URL(url).origin;
    const image = origin + '/api/image/tokens/' + networkName + '/' + tokenAddress;
    const uppercaseNetworkName = networkName.toUpperCase();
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
      query: TOKEN_QUERY,
      variables: {
        chain: uppercaseNetworkName,
        address: tokenAddress,
      },
    }, {
      headers,
      timeout: 5000,
    });

    const asset = response.data?.data?.token;
    if (!asset) {
      return undefined;
    }

    // 获取 token 图标，带兜底
    const tokenImage = await getImageWithFallback(
      asset.project?.logoUrl,
      `tokens/${uppercaseNetworkName}/${asset.id}.png`
    );

    const title = `${asset.symbol} (${asset.name}) on Uniswap`;

    const formattedAsset = {
      title,
      image,
      url,
      tokenData: {
        symbol: asset.symbol ?? 'UNK',
        name: asset.name ?? 'Token',
      },
      ogImage: tokenImage,
      name: asset.name ?? 'Token',
    };

    return formattedAsset;
  } catch (error) {
    console.error('Error fetching token data:', error);
    return undefined;
  }
}
