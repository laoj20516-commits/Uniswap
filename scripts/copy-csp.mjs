// Node.js (ESModule) 脚本：自动同步 CSP 配置文件到后端
// 用法：node scripts/copy-csp.mjs

import { copyFileSync, existsSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const source = resolve(__dirname, '../apps/web/public/csp.json');
const dest = resolve(__dirname, '../backend/public/csp.json');

console.log(`[INFO] 拷贝 CSP 配置文件...`);

if (existsSync(source)) {
  try {
    copyFileSync(source, dest);
    console.log(`[SUCCESS] 已将 ${source} 拷贝到 ${dest}`);
  } catch (err) {
    console.error(`[ERROR] 拷贝失败: ${err.message}`);
    process.exit(1);
  }
} else {
  console.error(`[ERROR] 源文件不存在: ${source}`);
  process.exit(1);
}
