#!/usr/bin/env node

/**
 * 与 backend/src/utils/runtimePaths 思路一致：用 process.cwd() 推导路径，避免 __dirname/import.meta.url 在 Turbo/不同 cwd 下解析错误。
 * 供 packages/uniswap/scripts 下 .mjs 脚本使用（无需包级 "type": "module"）。
 */

import fs from 'fs';
import path from 'path';

let cachedRepoRoot = null;
let cachedUniswapRoot = null;

function isRepoRoot(dir) {
  const p = path.resolve(dir);
  return (
    fs.existsSync(path.join(p, 'packages')) &&
    (fs.existsSync(path.join(p, 'apps')) || fs.existsSync(path.join(p, 'backend')))
  );
}

function isUniswapPackageRoot(dir) {
  const p = path.resolve(dir);
  return (
    fs.existsSync(path.join(p, 'package.json')) &&
    fs.existsSync(path.join(p, 'src')) &&
    fs.existsSync(path.join(p, 'scripts'))
  );
}

/**
 * 从 process.cwd() 向上查找 monorepo 根目录（含 packages 与 apps 或 backend）。
 */
export function getRepoRootDir() {
  if (cachedRepoRoot) return cachedRepoRoot;
  let dir = process.cwd();
  for (let i = 0; i < 10; i++) {
    if (isRepoRoot(dir)) {
      cachedRepoRoot = dir;
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  cachedRepoRoot = path.resolve(process.cwd());
  return cachedRepoRoot;
}

/**
 * 返回 packages/uniswap 包根目录。
 */
export function getUniswapPackageRoot() {
  if (cachedUniswapRoot) return cachedUniswapRoot;
  const cwd = path.resolve(process.cwd());
  if (isUniswapPackageRoot(cwd)) {
    cachedUniswapRoot = cwd;
    return cwd;
  }
  const repoRoot = getRepoRootDir();
  const candidate = path.join(repoRoot, 'packages', 'uniswap');
  if (isUniswapPackageRoot(candidate)) {
    cachedUniswapRoot = candidate;
    return candidate;
  }
  cachedUniswapRoot = candidate;
  return candidate;
}
