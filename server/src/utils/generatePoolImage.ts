import { createCanvas, loadImage, registerFont } from 'canvas';
import path from 'path';
import { getRGBColor } from './getRGBColor.js';

// 注册字体
const fontPath = path.join(process.cwd(), 'src/assets/fonts/Inter-Regular.ttf');
try {
  registerFont(fontPath, { family: 'Inter' });
} catch (error) {
  console.warn('Could not register Inter font, using fallback');
}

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
      console.warn('Failed to load token0 image:', error);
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
      console.warn('Failed to load token1 image:', error);
    }
  }

  // 池子名称
  ctx.font = 'bold 72px Inter, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(
    `${poolData.poolData?.token0Symbol || 'TOKEN0'}/${poolData.poolData?.token1Symbol || 'TOKEN1'}`,
    centerX,
    centerY + 80
  );

  // Fee tier 和 Protocol version
  ctx.font = '36px Inter, sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText(
    `${poolData.poolData?.feeTier || '0.3%'} • ${poolData.poolData?.protocolVersion || 'V3'}`,
    centerX,
    centerY + 130
  );

  // 水印
  try {
    const watermarkPath = path.join(process.cwd(), 'src/assets/watermark.png');
    const watermark = await loadImage(watermarkPath);
    const watermarkWidth = 324;
    const watermarkHeight = 74;
    const watermarkX = width - watermarkWidth - 40;
    const watermarkY = height - watermarkHeight - 40;

    ctx.drawImage(watermark, watermarkX, watermarkY, watermarkWidth, watermarkHeight);
  } catch (error) {
    console.warn('Failed to load watermark:', error);
    // 如果水印加载失败，绘制文字水印
    ctx.font = '24px Inter, sans-serif';
    ctx.fillStyle = '#6b7280';
    ctx.textAlign = 'right';
    ctx.fillText('Uniswap', width - 40, height - 40);
  }

  return canvas.toBuffer('image/png');
}
