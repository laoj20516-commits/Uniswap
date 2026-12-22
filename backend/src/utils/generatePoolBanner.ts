import { createCanvas, loadImage } from 'canvas';
import path from 'path';
import { getLogger } from './logger.js';
import { getFontFamily } from './fontUtils.js';
import { getPoolFromSubgraph } from './getPoolFromSubgraph.js';
import { getTokenInfo } from './getTokenInfo.js';
import { fetchTokenLogo } from './fetchTokenLogo.js';

export interface PoolBannerData {
  poolAddress: string;
  token0: {
    symbol: string;
    name: string;
    logoUrl?: string;
    price?: number;
  };
  token1: {
    symbol: string;
    name: string;
    logoUrl?: string;
    price?: number;
  };
  feeTier: string;
  liquidity: string;
  volume24h?: string;
  tvl?: string;
}

// 生成池子 banner 图片
export async function generatePoolBanner(poolAddress: string): Promise<Buffer> {
  const width = 1200;
  const height = 630;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 背景色
  ctx.fillStyle = '#0d111c';
  ctx.fillRect(0, 0, width, height);

  try {
    // 1. 从 The Graph 获取池子基础信息
    getLogger().info(`[BANNER] Fetching pool data for ${poolAddress}...`);
    const poolData = await getPoolFromSubgraph(poolAddress);

    if (!poolData) {
      throw new Error('Pool not found in The Graph');
    }

    // 2. 获取 token 详细信息
    const [token0Info, token1Info] = await Promise.all([
      getTokenInfo('ethereum', poolData.token0.id),
      getTokenInfo('ethereum', poolData.token1.id),
    ]);

    // 3. 获取 token logos
    const [token0Logo, token1Logo] = await Promise.all([
      fetchTokenLogo('ethereum', poolData.token0.id),
      fetchTokenLogo('ethereum', poolData.token1.id),
    ]);

    // 4. 计算 fee tier
    const feeTier = `${(poolData.feeTier || 3000) / 10000}%`;

    // 5. 绘制背景渐变
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
    gradient.addColorStop(1, 'rgba(255, 255, 255, 0.02)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    // 6. 绘制 token logos
    const iconSize = 120;
    const iconY = height / 2 - 100;

    // Token0 logo
    if (token0Logo) {
      try {
        const token0Image = await loadImage(token0Logo);
        const token0X = width / 2 - iconSize - 20;

        ctx.save();
        ctx.beginPath();
        ctx.arc(token0X + iconSize/2, iconY + iconSize/2, iconSize/2, 0, 2 * Math.PI);
        ctx.clip();
        ctx.drawImage(token0Image, token0X, iconY, iconSize, iconSize);
        ctx.restore();
      } catch (error) {
        getLogger().warn('Failed to load token0 logo', {
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // Token1 logo
    if (token1Logo) {
      try {
        const token1Image = await loadImage(token1Logo);
        const token1X = width / 2 + 20;

        ctx.save();
        ctx.beginPath();
        ctx.arc(token1X + iconSize/2, iconY + iconSize/2, iconSize/2, 0, 2 * Math.PI);
        ctx.clip();
        ctx.drawImage(token1Image, token1X, iconY, iconSize, iconSize);
        ctx.restore();
      } catch (error) {
        getLogger().warn('Failed to load token1 logo', {
          error: error instanceof Error ? error.message : String(error),
        })
      }
    }

    // 7. 绘制池子名称
    const poolName = `${token0Info?.symbol || poolData.token0.symbol}/${token1Info?.symbol || poolData.token1.symbol}`;
    ctx.font = getFontFamily('72px', 'bold');
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(poolName, width / 2, height / 2 + 50);

    // 8. 绘制 fee tier 和协议版本
    ctx.font = getFontFamily('36px');
    ctx.fillStyle = '#9ca3af';
    ctx.fillText(`${feeTier} • V3`, width / 2, height / 2 + 100);

    // 9. 绘制统计信息
    if (poolData.totalValueLockedUSD || poolData.volumeUSD) {
      ctx.font = getFontFamily('24px');
      ctx.fillStyle = '#6b7280';
      ctx.textAlign = 'center';

      const stats = [];
      if (poolData.totalValueLockedUSD) {
        const tvl = parseFloat(poolData.totalValueLockedUSD);
        stats.push(`TVL: $${formatNumber(tvl)}`);
      }
      if (poolData.volumeUSD) {
        const volume = parseFloat(poolData.volumeUSD);
        stats.push(`24h Vol: $${formatNumber(volume)}`);
      }

      ctx.fillText(stats.join(' • '), width / 2, height / 2 + 140);
    }

    // 10. 绘制水印
    try {
      const watermarkPath = path.join(process.cwd(), 'src/assets/watermark.png');
      const watermark = await loadImage(watermarkPath);
      const watermarkWidth = 324;
      const watermarkHeight = 74;
      const watermarkX = width - watermarkWidth - 40;
      const watermarkY = height - watermarkHeight - 40;

      ctx.drawImage(watermark, watermarkX, watermarkY, watermarkWidth, watermarkHeight);
    } catch (error) {
      getLogger().warn('Failed to load watermark', {
        error: error instanceof Error ? error.message : String(error),
      })
      // 如果水印加载失败，绘制文字水印
      ctx.font = getFontFamily('24px');
      ctx.fillStyle = '#6b7280';
      ctx.textAlign = 'right';
      ctx.fillText('Uniswap', width - 40, height - 40);
    }

    getLogger().info(`[BANNER] ✅ Successfully generated banner for ${poolName}`);
    return canvas.toBuffer('image/png');

  } catch (error) {
    getLogger().error(`[BANNER] Error generating banner for ${poolAddress}`, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })

    // 生成错误 banner
    ctx.font = getFontFamily('48px', 'bold');
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText('Pool Banner Not Available', width / 2, height / 2);

    ctx.font = getFontFamily('24px');
    ctx.fillStyle = '#9ca3af';
    ctx.fillText('Unable to generate pool preview', width / 2, height / 2 + 40);

    // 水印
    ctx.font = getFontFamily('24px');
    ctx.fillStyle = '#6b7280';
    ctx.textAlign = 'right';
    ctx.fillText('Uniswap', width - 40, height - 40);

    return canvas.toBuffer('image/png');
  }
}

// 格式化数字显示
function formatNumber(num: number): string {
  if (num >= 1e9) {
    return (num / 1e9).toFixed(1) + 'B';
  } else if (num >= 1e6) {
    return (num / 1e6).toFixed(1) + 'M';
  } else if (num >= 1e3) {
    return (num / 1e3).toFixed(1) + 'K';
  } else {
    return num.toFixed(0);
  }
}
