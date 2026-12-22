/**
 * 将 apps/web/build 复制到 backend/public/web，并复制 empty-token.webp 到 src/web/token-logos。
 * 供 copy-web-build.mjs 入口调用，也可被其他脚本 import 使用路径与工具函数。
 */

import fs from 'fs';
import path from 'path';

/**
 * 以脚本所在目录为基准解析 backend 与 repo 路径（不依赖 process.cwd()）。
 * @param {string} scriptDir - 脚本所在目录，如 path.dirname(fileURLToPath(import.meta.url))
 * @returns {{ backendPackageRoot: string, projectRoot: string, sourcePath: string, targetPath: string }}
 */
export function getPaths(scriptDir) {
  const backendPackageRoot = path.resolve(scriptDir, '..');
  const projectRoot = path.resolve(backendPackageRoot, '..');
  const sourcePath = path.join(projectRoot, 'apps', 'web', 'build');
  const targetPath = path.join(backendPackageRoot, 'public', 'web');
  return { backendPackageRoot, projectRoot, sourcePath, targetPath };
}

export function log(message, level = 'info') {
  const timestamp = new Date().toISOString();
  const prefix = level === 'error' ? '❌' : level === 'warn' ? '⚠️' : 'ℹ️';
  console.log(`${prefix} [${timestamp}] ${message}`);
}

function safeDestName(name) {
  if (typeof name !== 'string') return name;
  let s = name;
  while (s.length > 1 && s.endsWith('.')) s = s.slice(0, -1);
  return s || name;
}

/** 复制目录，将符号链接解析为普通文件/目录（Windows Turbo 友好） */
export function copyDir(src, dest) {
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

/** 递归删除目录（先删 symlink 再删文件，Windows 友好） */
export function removeDirRecursive(dir) {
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

/** 统计目录下文件数（跳过符号链接） */
export function countFiles(dir) {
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

/**
 * 与 {@link copyDir} 相同遍历规则，统计「写入目标后的叶子文件」唯一路径数。
 * 多个源文件名经 safeDestName 映射到同一目标路径时只计 1（与覆盖写入一致）。
 * 用于与 countFiles(target) 对比；raw 的 countFiles(source) 可能更大（例如 Windows 下 `a` 与 `a.`）。
 */
export function countUniqueDestLeavesMirroringCopy(src, dest) {
  const keys = new Set();
  function walk(s, d) {
    let entries;
    try {
      entries = fs.readdirSync(s, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const destName = safeDestName(entry.name);
      const srcPath = path.join(s, entry.name);
      const destPath = path.join(d, destName);
      if (entry.isSymbolicLink()) {
        try {
          const resolved = path.resolve(path.dirname(srcPath), fs.readlinkSync(srcPath));
          if (fs.existsSync(resolved)) {
            const stat = fs.statSync(resolved);
            if (stat.isDirectory()) {
              walk(resolved, destPath);
            } else {
              keys.add(path.normalize(destPath));
            }
          }
        } catch {
          /* 与 copyDir 一致：无法解析则跳过 */
        }
        continue;
      }
      if (entry.isDirectory()) {
        walk(srcPath, destPath);
      } else {
        keys.add(path.normalize(destPath));
      }
    }
  }
  walk(src, dest);
  return keys.size;
}

/**
 * 执行复制：将 apps/web/build 复制到 backend/public/web，并复制 empty-token.webp。
 * @param {string} scriptDir - 脚本所在目录（用于解析路径，通常为 path.dirname(fileURLToPath(import.meta.url))）
 */
export function run(scriptDir) {
  const { backendPackageRoot, projectRoot, sourcePath, targetPath } = getPaths(scriptDir);

  log('Starting web build files copy...');

  if (!fs.existsSync(sourcePath)) {
    log(`Source directory not found: ${sourcePath}`, 'error');
    log('Please build the web app first: cd ../apps/web && npm run build', 'warn');
    process.exit(1);
  }

  try {
    if (fs.existsSync(targetPath)) {
      removeDirRecursive(targetPath);
      log('Cleaned existing target directory');
    }

    copyDir(sourcePath, targetPath);

    const rawSourceLeaves = countFiles(sourcePath);
    const expectedTargetLeaves = countUniqueDestLeavesMirroringCopy(sourcePath, targetPath);
    const targetFiles = countFiles(targetPath);
    log(`Copy completed: ${targetFiles} files in ${targetPath}`);

    if (expectedTargetLeaves !== targetFiles) {
      log(
        `Warning: File count mismatch (expected from source walk: ${expectedTargetLeaves}, target on disk: ${targetFiles})`,
        'warn',
      );
    } else if (rawSourceLeaves !== expectedTargetLeaves) {
      log(
        `Note: build tree has ${rawSourceLeaves} source file entries vs ${expectedTargetLeaves} unique destination paths (e.g. safeDestName / trailing-dot collisions on Windows). Copy matches unique targets.`,
        'info',
      );
    }

    const emptyTokenSrc = path.join(projectRoot, 'apps', 'web', 'public', 'web', 'token-logos', 'empty-token.webp');
    const backendTokenLogosDir = path.join(backendPackageRoot, 'src', 'web', 'token-logos');
    if (fs.existsSync(emptyTokenSrc)) {
      if (!fs.existsSync(backendTokenLogosDir)) {
        fs.mkdirSync(backendTokenLogosDir, { recursive: true });
      }
      fs.copyFileSync(emptyTokenSrc, path.join(backendTokenLogosDir, 'empty-token.webp'));
      log('Copied empty-token.webp to backend package src/web/token-logos');
    }

    log('Web build files copy completed successfully!');
  } catch (error) {
    log(`Copy failed: ${error.message}`, 'error');
    process.exit(1);
  }
}
