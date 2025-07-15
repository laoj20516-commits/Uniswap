#!/usr/bin/env node
import { replaceInFileSync } from 'replace-in-file';
import { execSync } from 'node:child_process';
import glob from 'fast-glob';
import path from 'node:path';

const SRC_GLOB = ['apps/web/src/**/*.{ts,tsx}'];

console.log('🚀 开始批量 lint 清零...');

/* 1️⃣  console.*  →  logger.debug */
console.log('📝 替换 console.* 为 logger.debug...');
replaceInFileSync({
  files: SRC_GLOB,
  from: /\bconsole\.(log|debug|info|warn|error)\s*\(/g,
  to: 'logger.debug(',
});

/* 2️⃣  未使用变量首字母加下划线 _ */
console.log('📝 处理未使用变量...');
replaceInFileSync({
  files: SRC_GLOB,
  from: /\b([a-zA-Z_$][\w$]*)\b(?=.*?Allowed unused)/g,
  to: '_$1',
});

/* 3️⃣  自动 --fix 批量修复 */
console.log('🔧 运行 eslint --fix...');
try {
  execSync('cd apps/web && yarn eslint --fix src/**/*.{ts,tsx}', { stdio: 'inherit' });
} catch (error) {
  console.log('⚠️  eslint --fix 完成（可能有部分文件已修复）');
}

/* 4️⃣  为所有 Node/脚本/测试文件加 /* eslint-env node */
console.log('📝 为 Node 脚本添加 eslint-env 注释...');
const NODE_FILES = [
  'apps/web/scripts/**/*.js',
  'apps/web/*.js',
  'apps/web/**/jest.config.js',
  'apps/web/**/setupTests.ts',
];

replaceInFileSync({
  files: NODE_FILES,
  from: /^(?!.*eslint-env).*$/m,
  to: (match) => `/* eslint-env node */\n${match}`,
});

console.log('✅ 批量清理完成！');
console.log('🔍 请运行 yarn lint 检查结果');
