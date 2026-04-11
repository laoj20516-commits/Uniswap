#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const srcPath = path.join(__dirname, '../src/tokenlist.schema.json');
const destPath = path.join(__dirname, '../dist/tokenlist.schema.json');

// 确保dist目录存在
const distDir = path.dirname(destPath);
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

// 复制文件
try {
  fs.copyFileSync(srcPath, destPath);
  console.log('✅ Schema文件已复制到 dist/');
} catch (error) {
  console.error('❌ 复制schema文件失败:', error.message);
  process.exit(1);
}

// 写入对应的类型声明（TS 解析 ./tokenlist.schema.json 时会找 tokenlist.schema.json.d.ts）
const dtsPath = path.join(__dirname, '../dist/tokenlist.schema.json.d.ts');
fs.writeFileSync(
  dtsPath,
  'declare const schema: Record<string, unknown>;\nexport default schema;\n',
  'utf8'
);
console.log('✅ tokenlist.schema.json.d.ts 已写入 dist/'); 