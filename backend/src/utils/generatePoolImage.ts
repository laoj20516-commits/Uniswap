import { createCanvas, loadImage } from 'canvas'
import { getLogger } from './logger.js'
import { getFontFamily } from './fontUtils.js'
import { getRGBColor } from './getRGBColor.js'
import { getWatermarkPath } from './assetPaths.js'

export async function generatePoolImage(poolData: any): Promise<Buffer> {
  const width = 1200;
  const height = 630;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 背景色
  ctx.fillStyle = '#0d111c';
  ctx.fillRect(0, 0, width, height);

  // 获取 token 颜色用于背景渐变
  const token0Color = await getRGBColor(poolData.poolData?.token0Image);
  const token1Color = await getRGBColor(poolData.poolData?.token1Image);

  // 创建背景渐变
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, `rgba(${token0Color.red}, ${token0Color.green}, ${token0Color.blue}, 0.1)`);
  gradient.addColorStop(1, `rgba(${token1Color.red}, ${token1Color.green}, ${token1Color.blue}, 0.1)`);

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // 主要内容区域
  const centerX = width / 2;
  const centerY = height / 2;

  // Token 图标
  const iconSize = 120;
  const iconY = centerY - 50;

  // Token0 图标
  if (poolData.poolData?.token0Image) {
    try {
      const token0Image = await loadImage(poolData.poolData.token0Image);
      const token0X = centerX - iconSize - 20;
      ctx.save();
      ctx.beginPath();
      ctx.arc(token0X + iconSize/2, iconY + iconSize/2, iconSize/2, 0, 2 * Math.PI);
      ctx.clip();
      ctx.drawImage(token0Image, token0X, iconY, iconSize, iconSize);
      ctx.restore();
    } catch (error) {
      getLogger().warn('Failed to load token0 image', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  // Token1 图标
  if (poolData.poolData?.token1Image) {
    try {
      const token1Image = await loadImage(poolData.poolData.token1Image);
      const token1X = centerX + 20;
      ctx.save();
      ctx.beginPath();
      ctx.arc(token1X + iconSize/2, iconY + iconSize/2, iconSize/2, 0, 2 * Math.PI);
      ctx.clip();
      ctx.drawImage(token1Image, token1X, iconY, iconSize, iconSize);
      ctx.restore();
    } catch (error) {
      getLogger().warn('Failed to load token1 image', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }

  // Pool 名称
  const poolName = `${poolData.poolData?.token0Symbol || 'TOKEN0'}/${poolData.poolData?.token1Symbol || 'TOKEN1'}`;
  ctx.font = getFontFamily('72px', 'bold');
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(poolName, centerX, centerY + 50);

  // Fee tier 和协议版本（feeTier 可能是字符串 "0.3%" 或数字 3000）
  const rawFeeTier = poolData.poolData?.feeTier;
  const feeTier =
    rawFeeTier == null
      ? '0.3%'
      : typeof rawFeeTier === 'string'
        ? rawFeeTier.includes('%')
          ? rawFeeTier
          : `${Number(rawFeeTier) / 10000}%`
        : `${Number(rawFeeTier) / 10000}%`;
  ctx.font = getFontFamily('36px');
  ctx.fillStyle = '#9ca3af';
  const protocolVersion = poolData.poolData?.protocolVersion ?? 'V3';
  ctx.fillText(`${feeTier} • ${protocolVersion}`, centerX, centerY + 100);

  // 统计信息
  if (poolData.poolData?.tvl || poolData.poolData?.volume24h) {
    ctx.font = getFontFamily('24px');
    ctx.fillStyle = '#6b7280';
    ctx.textAlign = 'center';

    const stats = [];
    if (poolData.poolData.tvl) {
      stats.push(`TVL: $${formatNumber(poolData.poolData.tvl)}`);
    }
    if (poolData.poolData.volume24h) {
      stats.push(`24h Vol: $${formatNumber(poolData.poolData.volume24h)}`);
    }

    ctx.fillText(stats.join(' • '), centerX, centerY + 140);
  }

  // 水印（与 apps/web/public/images/324x74_App_Watermark.png 一致）
  try {
    const watermarkPath = getWatermarkPath();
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

  return canvas.toBuffer('image/png');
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
