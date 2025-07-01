// scripts/copy-csp.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);

// 源文件：server/public/csp.json
const srcPath  = path.resolve(__dirname, '../public/csp.json');
// 目标目录：项目根目录 public/
const destDir  = path.resolve(__dirname, '../dist/public');
const destPath = path.join(destDir, 'csp.json');

try {
  if (!fs.existsSync(srcPath)) {
    console.error('[copy-csp] 源文件不存在:', srcPath);
    process.exit(1);
  }
  fs.mkdirSync(destDir, { recursive: true });
  fs.copyFileSync(srcPath, destPath);
  console.log('[copy-csp] ✅ 已复制到', destPath);
} catch (err) {
  console.error('[copy-csp] ❌ 复制失败:', err);
  process.exit(1);
}
