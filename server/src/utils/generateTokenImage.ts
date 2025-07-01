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

export async function generateTokenImage(tokenData: any): Promise<Buffer> {
  const width = 1200;
  const height = 630;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 背景色
  ctx.fillStyle = '#0d111c';
  ctx.fillRect(0, 0, width, height);

  // 获取 token 颜色用于背景渐变
  const tokenColor = await getRGBColor(tokenData.ogImage);

  // 创建背景渐变
  const gradient = ctx.createLinearGradient(0, 0, width, height);
  gradient.addColorStop(0, `rgba(${tokenColor.red}, ${tokenColor.green}, ${tokenColor.blue}, 0.15)`);
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0.05)');

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // 主要内容区域
  const centerX = width / 2;
  const centerY = height / 2;

  // Token 图标
  const iconSize = 160;
  const iconY = centerY - 80;

  if (tokenData.ogImage) {
    try {
      const tokenImage = await loadImage(tokenData.ogImage);
      const iconX = centerX - iconSize - 40;

      ctx.save();
      ctx.beginPath();
      ctx.arc(iconX + iconSize/2, iconY + iconSize/2, iconSize/2, 0, 2 * Math.PI);
      ctx.clip();
      ctx.drawImage(tokenImage, iconX, iconY, iconSize, iconSize);
      ctx.restore();
    } catch (error) {
      console.warn('Failed to load token image:', error);
    }
  }

  // Token 符号
  ctx.font = 'bold 96px Inter, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.fillText(
    tokenData.tokenData?.symbol || 'TOKEN',
    centerX + 20,
    centerY
  );

  // Token 名称
  ctx.font = '48px Inter, sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText(
    tokenData.name || 'Token',
    centerX + 20,
    centerY + 60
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
