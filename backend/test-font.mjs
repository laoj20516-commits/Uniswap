import { registerFont, createCanvas } from 'canvas';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('🔍 开始字体注册测试...');

const fontPath = path.join(__dirname, 'src/assets/fonts/Inter-Regular.ttf');
console.log('字体路径:', fontPath);
console.log('文件存在:', fs.existsSync(fontPath));

if (fs.existsSync(fontPath)) {
  const stats = fs.statSync(fontPath);
  console.log('文件大小:', (stats.size / 1024).toFixed(2), 'KB');
  try {
    registerFont(fontPath, { family: 'Inter' });
    console.log('✅ 字体注册成功！');
    // 测试渲染
    const canvas = createCanvas(300, 100);
    const ctx = canvas.getContext('2d');
    ctx.font = '30px Inter';
    ctx.fillStyle = 'black';
    ctx.fillText('Hello, 世界', 10, 50);
    const out = fs.createWriteStream('font-test.png');
    canvas.createPNGStream().pipe(out);
    out.on('finish', () => {
      console.log('✅ 测试图片已生成: font-test.png');
    });
  } catch (error) {
    console.error('❌ 字体注册失败:', error.message);
  }
} else {
  console.error('❌ 字体文件不存在');
} 