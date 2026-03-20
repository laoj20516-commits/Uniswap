/**
 * 将 backend/src/web 下的 token logos 同步到 apps/web/public/web，
 * 包含：token-logos/（兼容）和 URL 结构目录（raw.githubusercontent.com/... 等）。
 * 使前端开发/构建时可直接通过 /web/... 加载本地 logo，无需走后端或 image-proxy。
 *
 * 运行时机：yarn start / yarn build 前自动执行（见 package.json prestart / prebuild）。
 * 也可手动执行：yarn copy-token-logos
 *
 * 使用 CJS + process.cwd() 推导路径，与 scripts/utils/repoPaths 逻辑一致（不依赖 ESM，无需包级 type: module）。
 */

const fs = require('fs');
const path = require('path');

function isRepoRoot(dir) {
  const p = path.resolve(dir);
  return (
    fs.existsSync(path.join(p, 'packages')) &&
    (fs.existsSync(path.join(p, 'apps')) || fs.existsSync(path.join(p, 'backend')))
  );
}
function getRepoRootDir() {
  let dir = process.cwd();
  for (let i = 0; i < 10; i++) {
    if (isRepoRoot(dir)) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.resolve(process.cwd());
}
function isAppsWebRoot(dir) {
  const p = path.resolve(dir);
  return (
    fs.existsSync(path.join(p, 'package.json')) &&
    fs.existsSync(path.join(p, 'public')) &&
    fs.existsSync(path.join(p, 'src'))
  );
}
function getAppsWebRoot() {
  const cwd = path.resolve(process.cwd());
  if (isAppsWebRoot(cwd)) return cwd;
  return path.join(getRepoRootDir(), 'apps', 'web');
}

const APP_WEB_DIR = getAppsWebRoot();
const BACKEND_WEB_DIR = path.join(getRepoRootDir(), 'backend', 'src', 'web');
const PUBLIC_WEB_DIR = path.join(APP_WEB_DIR, 'public', 'web');

function copyRecursive(src, dest) {
  if (!fs.existsSync(src)) {
    return 0;
  }
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
  }
  let count = 0;
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
      count++;
    }
  }
  return count;
}

/** 是否像 URL host 的目录名（如 raw.githubusercontent.com） */
function isHostLikeDir(name) {
  return name.includes('.') && !name.endsWith('.json');
}

try {
  let total = 0;

  // 1) 复制 token-logos（向后兼容）
  const tokenLogosSrc = path.join(BACKEND_WEB_DIR, 'token-logos');
  const tokenLogosDest = path.join(PUBLIC_WEB_DIR, 'token-logos');
  const n1 = copyRecursive(tokenLogosSrc, tokenLogosDest);
  if (n1 > 0) total += n1;

  // 2) 复制 URL 结构子目录（raw.githubusercontent.com 等）
  if (fs.existsSync(BACKEND_WEB_DIR)) {
    const entries = fs.readdirSync(BACKEND_WEB_DIR, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory() && isHostLikeDir(entry.name)) {
        const srcPath = path.join(BACKEND_WEB_DIR, entry.name);
        const destPath = path.join(PUBLIC_WEB_DIR, entry.name);
        const n = copyRecursive(srcPath, destPath);
        if (n > 0) {
          total += n;
        }
      }
    }
  }

  if (total > 0) {
    console.log('[copy-token-logos] Synced', total, 'files to public/web');
  }
} catch (err) {
  console.error('[copy-token-logos] Error:', err.message);
  process.exit(1);
}
