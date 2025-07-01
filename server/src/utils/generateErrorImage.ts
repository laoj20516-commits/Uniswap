import { createCanvas, registerFont } from 'canvas';
import path from 'path';

// 注册字体
const fontPath = path.join(process.cwd(), 'src/assets/fonts/Inter-Regular.ttf');
try {
  registerFont(fontPath, { family: 'Inter' });
} catch (error) {
  console.warn('Could not register Inter font, using fallback');
}

export async function generateErrorImage(): Promise<Buffer> {
  const width = 1200;
  const height = 630;
  const canvas = createCanvas(width, height);
  const ctx = canvas.getContext('2d');

  // 背景色
  ctx.fillStyle = '#0d111c';
  ctx.fillRect(0, 0, width, height);

  // 主要内容区域
  const centerX = width / 2;
  const centerY = height / 2;

  // 错误图标（简单的 X）
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(centerX - 60, centerY - 60);
  ctx.lineTo(centerX + 60, centerY + 60);
  ctx.moveTo(centerX + 60, centerY - 60);
  ctx.lineTo(centerX - 60, centerY + 60);
  ctx.stroke();

  // 错误信息
  ctx.font = 'bold 48px Inter, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText('Image Not Available', centerX, centerY + 100);

  // 副标题
  ctx.font = '24px Inter, sans-serif';
  ctx.fillStyle = '#9ca3af';
  ctx.fillText('Unable to generate preview image', centerX, centerY + 140);

  // 水印
  ctx.font = '24px Inter, sans-serif';
  ctx.fillStyle = '#6b7280';
  ctx.textAlign = 'right';
  ctx.fillText('Uniswap', width - 40, height - 40);

  return canvas.toBuffer('image/png');
}
