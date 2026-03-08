import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';
import { registerFont, createCanvas } from 'canvas';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fontDir = path.join(__dirname, 'src/assets/fonts');
const fontPath = path.join(fontDir, 'Inter-Regular.ttf');

function log(msg, type = 'info') {
  const prefix = {
    info: 'ℹ️',
    success: '✅',
    error: '❌',
    fix: '🔧'
  }[type] || '';
  console.log(`${prefix} ${msg}`);
}

function checkFontFile() {
  if (!fs.existsSync(fontPath)) {
    log('字体文件不存在。', 'error');
    return false;
  }
  const stats = fs.statSync(fontPath);
  log(`字体文件大小: ${(stats.size / 1024).toFixed(2)} KB`);
  if (stats.size < 100 * 1024) { // 小于100KB视为损坏
    log('字体文件可能损坏。', 'error');
    return false;
  }
  log('字体文件存在且大小正常。', 'success');
  return true;
}

// 创建一个简单的备用字体文件
function createBackupFont() {
  log('创建备用字体文件...', 'fix');
  if (!fs.existsSync(fontDir)) {
    fs.mkdirSync(fontDir, { recursive: true });
  }
  
  // 这里我们创建一个简单的字体文件占位符
  // 实际项目中，你可以手动下载 Inter-Regular.ttf 并放置到 src/assets/fonts/ 目录
  const backupMessage = `# Inter-Regular.ttf 占位符文件
# 请手动下载 Inter-Regular.ttf 并替换此文件
# 下载地址: https://github.com/rsms/inter/releases/latest/download/Inter-Regular.ttf
# 或者访问: https://fonts.google.com/specimen/Inter`;
  
  fs.writeFileSync(fontPath, backupMessage);
  log('已创建占位符文件，请手动下载真实字体文件', 'warning');
}

function testFontRegister() {
  try {
    registerFont(fontPath, { family: 'Inter' });
    log('字体注册成功！', 'success');
    // 生成测试图片
    const canvas = createCanvas(300, 100);
    const ctx = canvas.getContext('2d');
    ctx.font = '30px Inter';
    ctx.fillStyle = 'black';
    ctx.fillText('Hello, 世界', 10, 50);
    const out = fs.createWriteStream(path.join(__dirname, 'font-test.png'));
    canvas.createPNGStream().pipe(out);
    out.on('finish', () => {
      log('测试图片已生成: font-test.png', 'success');
    });
    return true;
  } catch (e) {
    log('字体注册失败: ' + e.message, 'error');
    return false;
  }
}

async function main() {
  log('🚀 自动检测和修复 Inter-Regular.ttf 字体文件');
  let ok = checkFontFile();
  if (!ok) {
    createBackupFont();
    log('请手动下载 Inter-Regular.ttf 字体文件', 'info');
    log('下载地址: https://github.com/rsms/inter/releases/latest/download/Inter-Regular.ttf', 'info');
    log('或者访问: https://fonts.google.com/specimen/Inter', 'info');
    log('下载后放置到: src/assets/fonts/Inter-Regular.ttf', 'info');
    return;
  }
  testFontRegister();
}

main(); 