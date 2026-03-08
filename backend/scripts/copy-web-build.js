#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const sourcePath = path.resolve(__dirname, '../../apps/web/build');
const targetPath = path.resolve(__dirname, '../public/web');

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

// Windows 下文件名以 . 结尾无效，易导致 symlink/删除报错，归一化为去掉末尾的点
function safeDestName(name) {
  if (typeof name !== 'string') return name;
  let s = name;
  while (s.length > 1 && s.endsWith('.')) s = s.slice(0, -1);
  return s || name;
}

// 复制时将符号链接解析为普通文件/目录，避免产出中含 symlink，防止 Turbo 缓存时报 "failed to query metadata of symlink"（Windows）
function copyDir(src, dest) {
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }

  let entries;
  try {
    entries = fs.readdirSync(src, { withFileTypes: true });
  } catch (err) {
    return;
  }

  for (const entry of entries) {
    const destName = safeDestName(entry.name);
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, destName);

    if (entry.isSymbolicLink()) {
      try {
        const resolved = path.resolve(path.dirname(srcPath), fs.readlinkSync(srcPath));
        if (fs.existsSync(resolved)) {
          const stat = fs.statSync(resolved);
          if (stat.isDirectory()) {
            if (!fs.existsSync(destPath)) fs.mkdirSync(destPath, { recursive: true });
            copyDir(resolved, destPath);
          } else {
            fs.copyFileSync(resolved, destPath);
          }
        }
      } catch {
        // 无法解析的 symlink 跳过
      }
      continue;
    }

    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

// 递归删除目录，先删 symlink 再删普通文件/子目录，避免 Windows 上 rmSync 对 symlink 残留导致 Turbo 报错
function removeDirRecursive(dir) {
  if (!fs.existsSync(dir)) return;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    try {
      if (entry.isSymbolicLink()) {
        fs.unlinkSync(full);
      } else if (entry.isDirectory()) {
        removeDirRecursive(full);
      } else {
        fs.unlinkSync(full);
      }
    } catch {
      // 忽略以点结尾等 Windows 非法路径
    }
  }
  try {
    fs.rmdirSync(dir);
  } catch {
    // 目录非空或权限问题则忽略
  }
}

try {
  if (fs.existsSync(targetPath)) {
    removeDirRecursive(targetPath);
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

  // 复制 empty-token.webp 到 backend/src/web/token-logos（供 image-proxy 占位符使用）
  const emptyTokenSrc = path.join(__dirname, '../../apps/web/public/web/token-logos/empty-token.webp');
  const backendTokenLogosDir = path.join(__dirname, '../src/web/token-logos');
  const emptyTokenDest = path.join(backendTokenLogosDir, 'empty-token.webp');
  if (fs.existsSync(emptyTokenSrc)) {
    if (!fs.existsSync(backendTokenLogosDir)) {
      fs.mkdirSync(backendTokenLogosDir, { recursive: true });
    }
    fs.copyFileSync(emptyTokenSrc, emptyTokenDest);
    log('Copied empty-token.webp to backend/src/web/token-logos');
  }

} catch (error) {
  log(`Copy failed: ${error.message}`, 'error');
  process.exit(1);
}

// 统计文件数量（跳过符号链接，避免无效路径报错）
function countFiles(dir) {
  let count = 0;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (err) {
    return 0;
  }
  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      count += countFiles(path.join(dir, entry.name));
    } else {
      count++;
    }
  }
  return count;
}

log('Web build files copy completed successfully!');
