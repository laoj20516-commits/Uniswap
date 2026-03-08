#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sourcePath = path.join(__dirname, '../../apps/web/build');
const targetPath = path.join(__dirname, '../public/web');

console.log('🚀 Starting deployment preparation...');
console.log(`📁 Source: ${sourcePath}`);
console.log(`📁 Target: ${targetPath}`);

// 检查源目录是否存在
if (!fs.existsSync(sourcePath)) {
  console.error('❌ Source directory not found:', sourcePath);
  console.log('💡 Please build the web app first: cd ../apps/web && npm run build');
  process.exit(1);
}

// 确保目标目录存在
if (!fs.existsSync(targetPath)) {
  fs.mkdirSync(targetPath, { recursive: true });
  console.log('✅ Created target directory');
}

// 复制文件
function copyDir(src, dest) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

try {
  // 清空目标目录
  if (fs.existsSync(targetPath)) {
    fs.rmSync(targetPath, { recursive: true, force: true });
    console.log('🧹 Cleaned target directory');
  }

  copyDir(sourcePath, targetPath);
  console.log('✅ Web build files copied successfully');

} catch (error) {
  console.error('❌ Error during deployment:', error);
  process.exit(1);
}

console.log('🎉 Deployment preparation completed!');
console.log('📝 Next steps:');
console.log('   1. Build the server: npm run build');
console.log('   2. Start production: npm run start:prod');
console.log('');
console.log('💡 Note: The server will automatically copy web build files if they don\'t exist in public/web/');
