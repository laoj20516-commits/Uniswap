// 自动检查 package.json 依赖，发现 uniswap 相关依赖建议 fork，其他依赖建议锁定版本
// 用法：node scripts/checkUniswapDeps.js

const fs = require('fs');
const path = require('path');

function checkDeps(pkgPath) {
  if (!fs.existsSync(pkgPath)) return;
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const deps = Object.assign({}, pkg.dependencies || {}, pkg.devDependencies || {});
  for (const [name, version] of Object.entries(deps)) {
    if (name.includes('uniswap')) {
      if (version.startsWith('workspace:') || version.startsWith('^') || version.startsWith('~') || version === 'latest') {
        console.warn(`⚠️  建议 fork 并自维护依赖：${name}@${version}`);
      } else {
        console.log(`✅ ${name}@${version} 已锁定，可控`);
      }
    } else {
      if (version === 'latest' || version.startsWith('^') || version.startsWith('~')) {
        console.warn(`⚠️  建议锁定版本，避免不可控升级：${name}@${version}`);
      }
    }
  }
}

const roots = [
  path.resolve(__dirname, '../package.json'),
  path.resolve(__dirname, '../backend/package.json'),
  path.resolve(__dirname, '../apps/web/package.json'),
];

for (const pkgPath of roots) {
  if (fs.existsSync(pkgPath)) {
    console.log(`\n检查依赖：${pkgPath}`);
    checkDeps(pkgPath);
  }
}
