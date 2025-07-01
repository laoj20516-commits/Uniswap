#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sourcePath = path.join(__dirname, '../../apps/web/build');
const targetPath = path.join(__dirname, '../public/web');

// 日志函数
function log(message, level = 'info') {
  const timestamp = new Date().toISOString();
  const prefix = level === 'error' ? '❌' : level === 'warn' ? '⚠️' : 'ℹ️';
  console.log(`${prefix} [${timestamp}] ${message}`);
}

log('Starting web build files copy...');

// 检查源目录
if (!fs.existsSync(sourcePath)) {
  log(`Source directory not found: ${sourcePath}`, 'error');
  log('Please build the web app first: cd ../apps/web && npm run build', 'warn');
  process.exit(1);
}

// 清理并复制文件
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
  // 清空目标目录（避免残留文件）
  if (fs.existsSync(targetPath)) {
    fs.rmSync(targetPath, { recursive: true, force: true });
    log('Cleaned existing target directory');
  }

  // 复制文件
  copyDir(sourcePath, targetPath);

  // 验证复制结果
  const sourceFiles = countFiles(sourcePath);
  const targetFiles = countFiles(targetPath);

  log(`Copy completed: ${sourceFiles} files copied to ${targetPath}`);

  if (sourceFiles !== targetFiles) {
    log(`Warning: File count mismatch (source: ${sourceFiles}, target: ${targetFiles})`, 'warn');
  }

} catch (error) {
  log(`Copy failed: ${error.message}`, 'error');
  process.exit(1);
}

// 统计文件数量
function countFiles(dir) {
  let count = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });

  for (const entry of entries) {
    if (entry.isDirectory()) {
      count += countFiles(path.join(dir, entry.name));
    } else {
      count++;
    }
  }

  return count;
}

log('Web build files copy completed successfully!');
