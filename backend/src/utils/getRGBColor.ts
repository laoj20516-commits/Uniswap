import { createCanvas, loadImage } from 'canvas';
import { getLogger } from './logger.js';

const DEFAULT_COLOR = { red: 35, green: 43, blue: 43 };

export async function getRGBColor(imageUrl: string | undefined): Promise<{ red: number; green: number; blue: number }> {
  if (!imageUrl) {
    return DEFAULT_COLOR;
  }

  try {
    const image = await loadImage(imageUrl);
    const canvas = createCanvas(image.width, image.height);
    const ctx = canvas.getContext('2d');

    ctx.drawImage(image, 0, 0);
    const imageData = ctx.getImageData(0, 0, image.width, image.height);
    const data = imageData.data;

    let red = 0;
    let green = 0;
    let blue = 0;
    let count = 0;

    // 计算平均颜色
    for (let i = 0; i < data.length; i += 4) {
      const alpha = data[i + 3];
      if (alpha > 0) { // 只计算非透明像素
        red += data[i];
        green += data[i + 1];
        blue += data[i + 2];
        count++;
      }
    }

    if (count === 0) {
      return DEFAULT_COLOR;
    }

    red = Math.floor(red / count);
    green = Math.floor(green / count);
    blue = Math.floor(blue / count);

    return { red, green, blue };
  } catch (error) {
    getLogger().error('Error extracting color from image', {
      imageUrl,
      error: error instanceof Error ? error.message : String(error),
    })
    return DEFAULT_COLOR;
  }
}
