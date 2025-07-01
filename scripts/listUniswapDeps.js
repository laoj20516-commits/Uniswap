// 列出所有 package.json 中的 @uniswap/xxx 依赖及其版本，导出为清单
const fs = require('fs');
const path = require('path');

function getAllPackageJsons(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const filePath = path.join(dir, file);
    if (file === 'node_modules') continue;
    if (fs.statSync(filePath).isDirectory()) {
      results = results.concat(getAllPackageJsons(filePath));
    } else if (file === 'package.json') {
      results.push(filePath);
    }
  }
  return results;
}

function collectUniswapDeps(obj, pkgPath, result) {
  ['dependencies', 'devDependencies', 'peerDependencies', 'resolutions'].forEach(depType => {
    if (!obj[depType]) return;
    for (const [dep, version] of Object.entries(obj[depType])) {
      if (dep.startsWith('@uniswap/')) {
        result.push({
          package: dep,
          version,
          depType,
          file: pkgPath
        });
      }
    }
  });
}

function main() {
  const root = path.resolve(__dirname, '..');
  const allPkgs = getAllPackageJsons(root);
  const result = [];
  for (const pkgPath of allPkgs) {
    let obj;
    try {
      obj = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    } catch (e) {
      continue;
    }
    collectUniswapDeps(obj, pkgPath, result);
  }
  // 去重（同一个包名+版本只保留一条）
  const unique = [];
  const seen = new Set();
  for (const item of result) {
    const key = item.package + '@' + item.version;
    if (!seen.has(key)) {
      unique.push(item);
      seen.add(key);
    }
  }
  const outPath = path.join(root, 'uniswap-deps-list.json');
  fs.writeFileSync(outPath, JSON.stringify(unique, null, 2));
  console.log('已导出所有 @uniswap/xxx 依赖清单:', outPath);
}

main();
