import { Router } from 'express';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { getPool } from '../utils/getPool.js';
import { getToken } from '../utils/getToken.js';
import { generatePoolImage } from '../utils/generatePoolImage.js';
import { generateTokenImage } from '../utils/generateTokenImage.js';
import { generateErrorImage } from '../utils/generateErrorImage.js';
import { getPoolFromSubgraph } from '../utils/getPoolFromSubgraph.js';
import { fetchTokenLogo } from '../utils/fetchTokenLogo.js';
import { getTokenInfo } from '../utils/getTokenInfo.js';
import { generatePoolBanner } from '../utils/generatePoolBanner.js';

const router = Router();

// 代理到现有的 Uniswap 系统
const UNISWAP_API_BASE = process.env.REACT_APP_UNISWAP_BASE_API_URL || 'https://interface.gateway.uniswap.org';

// 缓存目录
const cacheDir = path.join(process.cwd(), 'cache');
const poolCacheDir = path.join(cacheDir, 'pool-images');
const tokenCacheDir = path.join(cacheDir, 'token-images');
const bannerCacheDir = path.join(cacheDir, 'banner-images');

// 确保缓存目录存在
if (!fs.existsSync(poolCacheDir)) {
  fs.mkdirSync(poolCacheDir, { recursive: true });
}
if (!fs.existsSync(tokenCacheDir)) {
  fs.mkdirSync(tokenCacheDir, { recursive: true });
}
if (!fs.existsSync(bannerCacheDir)) {
  fs.mkdirSync(bannerCacheDir, { recursive: true });
}

// 带兜底的图片获取函数
async function getImageWithFallback(originalUrl: string, fallbackPath: string): Promise<Buffer | null> {
  try {
    // 主线路：尝试从原始 URL 获取
    console.log(`[PROXY] Trying official API: ${originalUrl}`);
    const response = await axios.get(originalUrl, {
      responseType: 'arraybuffer',
      timeout: 5000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
        'Accept': 'image/png,image/*,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Cache-Control': 'no-cache',
        'Referer': 'https://app.uniswap.org/',
      }
    });

    console.log(`[PROXY] Successfully fetched from official API`);
    return Buffer.from(response.data);
  } catch (error: any) {
    console.log(`[PROXY] Official API failed (${error.response?.status || 'timeout'}), trying GitHub fallback`);

    try {
      // 兜底线路：从 GitHub 获取
      const githubUrl = `https://raw.githubusercontent.com/Uniswap/interface/main/public/img/token/${fallbackPath}`;
      console.log(`[FALLBACK] Trying GitHub: ${githubUrl}`);

      const fallbackResponse = await axios.get(githubUrl, {
        responseType: 'arraybuffer',
        timeout: 5000,
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/114.0.5735.110 Safari/537.36',
        }
      });

      console.log(`[FALLBACK] Successfully fetched from GitHub`);
      return Buffer.from(fallbackResponse.data);
    } catch (fallbackError) {
      console.error(`[FALLBACK] GitHub fallback also failed for ${fallbackPath}:`, fallbackError);
      return null;
    }
  }
}

// 池子图片生成 - 完整的缓存+代理+本地生成+降级方案
router.get('/pools/:network/:address', async (req, res) => {
  try {
    const { network, address } = req.params;
    const cachePath = path.join(poolCacheDir, `${network}_${address}.png`);

    // 1. 检查缓存
    if (fs.existsSync(cachePath)) {
      console.log(`[CACHE] Serving cached pool image: ${network}/${address}`);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(cachePath);
    }

    // 2. 尝试官方接口 + GitHub 兜底
    const officialUrl = `https://app.uniswap.org/api/image/pools/${network}/${address}`;
    const fallbackPath = `pools/${network.toUpperCase()}/${address}.png`;

    const proxyBuffer = await getImageWithFallback(officialUrl, fallbackPath);
    if (proxyBuffer) {
      // 保存到缓存
      fs.writeFileSync(cachePath, proxyBuffer);
      console.log(`[PROXY] Successfully proxied and cached pool image: ${network}/${address}`);

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(proxyBuffer);
    }

    // 3. 本地生成
    try {
      console.log(`[LOCAL] Generating pool image locally: ${network}/${address}`);
      const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
      const poolData = await getPool(network, address, url);

      if (!poolData) {
        throw new Error('Pool data not found');
      }

      const buffer = await generatePoolImage(poolData);

      // 保存到缓存
      fs.writeFileSync(cachePath, buffer);
      console.log(`[LOCAL] Successfully generated and cached pool image: ${network}/${address}`);

      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(buffer);
    } catch (error) {
      console.error(`[LOCAL] Local generation failed for pool ${network}/${address}:`, error);
    }

    // 4. 降级到错误图片
    console.log(`[FALLBACK] Using error image for pool: ${network}/${address}`);
    const errorBuffer = await generateErrorImage();

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300'); // 错误图片缓存时间短一些
    res.send(errorBuffer);
  } catch (error) {
    console.error('Error in pool image generation:', error);
    res.status(500).json({ error: 'Failed to generate pool image' });
  }
});

// 代币图片生成 - 多级兜底
router.get('/tokens/:network/:address', async (req, res) => {
  try {
    const { network, address } = req.params;
    const cachePath = path.join(tokenCacheDir, `${network}_${address}.png`);

    // 1. 检查缓存
    if (fs.existsSync(cachePath)) {
      console.log(`[CACHE] Serving cached token image: ${network}/${address}`);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(cachePath);
    }

    // 2. 获取 token logo (多级兜底)
    let buffer;
    try {
      buffer = await fetchTokenLogo(network, address);
    } catch (logoError) {
      console.warn(`[TOKEN] fetchTokenLogo failed for ${network}/${address}, fallback to local generation.`, logoError);
    }

    if (!buffer) {
      try {
        // 本地生成图片兜底
        const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
        const tokenData = await getToken(network, address, url);
        if (!tokenData) throw new Error('Token data not found');
        buffer = await generateTokenImage(tokenData);
        console.log(`[TOKEN] Locally generated token image for ${network}/${address}`);
      } catch (genError) {
        console.error(`[TOKEN] Local generation failed for ${network}/${address}:`, genError);
      }
    }

    if (buffer) {
      fs.writeFileSync(cachePath, buffer);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(buffer);
    }

    // 3. 降级到错误图片
    const errorBuffer = await generateErrorImage();
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(errorBuffer);
  } catch (error) {
    console.error('Error in token image generation:', error);
    res.status(500).json({ error: 'Failed to generate token image' });
  }
});

// 池子 banner 生成 - 使用 The Graph + CoinGecko + 多级 logo 兜底
router.get('/pools/:network/:address/banner', async (req, res) => {
  try {
    const { network, address } = req.params;
    const cachePath = path.join(bannerCacheDir, `${network}_${address}_banner.png`);

    // 1. 检查缓存
    if (fs.existsSync(cachePath)) {
      console.log(`[CACHE] Serving cached pool banner: ${network}/${address}`);
      res.setHeader('Content-Type', 'image/png');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.sendFile(cachePath);
    }

    // 2. 生成 banner
    console.log(`[BANNER] Generating pool banner: ${network}/${address}`);
    const buffer = await generatePoolBanner(address);

    // 保存到缓存
    fs.writeFileSync(cachePath, buffer);
    console.log(`[BANNER] Successfully generated and cached pool banner: ${network}/${address}`);

    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(buffer);
  } catch (error) {
    console.error('Error in pool banner generation:', error);
    res.status(500).json({ error: 'Failed to generate pool banner' });
  }
});

// 池子数据 API - 优先 The Graph
router.get('/pools/:network/:address/data', async (req, res) => {
  try {
    const { network, address } = req.params;
    // 1. The Graph
    const poolData = await getPoolFromSubgraph(address);
    if (!poolData) {
      return res.status(404).json({ error: 'Pool not found' });
    }
    res.json(poolData);
  } catch (error) {
    console.error('Error fetching pool data:', error);
    res.status(500).json({ error: 'Failed to fetch pool data' });
  }
});

// Token 信息 API - CoinGecko + 链上兜底
router.get('/tokens/:network/:address/info', async (req, res) => {
  try {
    const { network, address } = req.params;
    const tokenInfo = await getTokenInfo(network, address);
    if (!tokenInfo) {
      return res.status(404).json({ error: 'Token not found' });
    }
    res.json(tokenInfo);
  } catch (error) {
    console.error('Error fetching token info:', error);
    res.status(500).json({ error: 'Failed to fetch token info' });
  }
});

// 批量获取 token 信息
router.post('/tokens/:network/batch', async (req, res) => {
  try {
    const { network } = req.params;
    const { addresses } = req.body;

    if (!Array.isArray(addresses)) {
      return res.status(400).json({ error: 'Addresses must be an array' });
    }

    const tokenInfos = await Promise.all(
      addresses.map(async (address: string) => {
        try {
          return await getTokenInfo(network, address);
        } catch (error) {
          console.error(`Error fetching token ${address}:`, error);
          return null;
        }
      })
    );

    const validInfos = tokenInfos.filter(info => info !== null);
    res.json(validInfos);
  } catch (error) {
    console.error('Error in batch token info:', error);
    res.status(500).json({ error: 'Failed to fetch batch token info' });
  }
});

export default router;
