// 校验 repo 根目录 .env.defaults 存在（后端统一只从此文件获取）
// 用法：node scripts/validateEnv.js

const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '../..');
const defaultsPath = path.join(repoRoot, '.env.defaults');

console.log('--- 环境变量校验 ---');

if (!fs.existsSync(defaultsPath)) {
  console.error('❌ .env.defaults 不存在:', defaultsPath);
  process.exit(1);
}

console.log('✅ .env.defaults 存在:', defaultsPath);
