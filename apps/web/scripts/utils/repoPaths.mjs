#!/usr/bin/env node

/**
 * 用 process.cwd() 推导路径，避免 __dirname/import.meta.url 在 Turbo/不同 cwd 下解析错误。
 * 供 apps/web/scripts 下 .mjs 脚本使用（.mjs 入口才能以 ESM 加载本模块，无需包级 "type": "module"）。
 */

import fs from 'fs';
import path from 'path';

let cachedRepoRoot = null;
let cachedAppsWebRoot = null;

function isRepoRoot(dir) {
  const p = path.resolve(dir);
  return (
    fs.existsSync(path.join(p, 'packages')) &&
    (fs.existsSync(path.join(p, 'apps')) || fs.existsSync(path.join(p, 'backend')))
  );
}

function isAppsWebRoot(dir) {
  const p = path.resolve(dir);
  return (
    fs.existsSync(path.join(p, 'package.json')) &&
    fs.existsSync(path.join(p, 'public')) &&
    fs.existsSync(path.join(p, 'src'))
  );
}

/**
 * 从 process.cwd() 向上查找 monorepo 根目录。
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
 * 返回 apps/web 应用根目录。
 */
export function getAppsWebRoot() {
  if (cachedAppsWebRoot) return cachedAppsWebRoot;
  const cwd = path.resolve(process.cwd());
  if (isAppsWebRoot(cwd)) {
    cachedAppsWebRoot = cwd;
    return cwd;
  }
  const repoRoot = getRepoRootDir();
  const candidate = path.join(repoRoot, 'apps', 'web');
  if (isAppsWebRoot(candidate)) {
    cachedAppsWebRoot = candidate;
    return candidate;
  }
  cachedAppsWebRoot = candidate;
  return candidate;
}
