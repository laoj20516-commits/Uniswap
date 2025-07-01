// 自动检测并一键替换 package.json 中的 workspace、^、~、latest 依赖为具体版本
// 用法：node scripts/lockDeps.js

const fs = require('fs');
const path = require('path');

function getAllPackageJsons(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const filePath = path.join(dir, file);
    // 跳过 node_modules
    if (file === 'node_modules') continue;
    if (fs.statSync(filePath).isDirectory()) {
      results = results.concat(getAllPackageJsons(filePath));
    } else if (file === 'package.json') {
      results.push(filePath);
    }
  }
  return results;
}

function lockDepsInPkg(pkgPath) {
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  } catch (e) {
    console.error(`无法解析 JSON，已跳过: ${pkgPath}`);
    return;
  }
  let changed = false;
  ['dependencies', 'devDependencies', 'peerDependencies', 'resolutions'].forEach(depType => {
    if (!pkg[depType]) return;
    for (const [dep, version] of Object.entries(pkg[depType])) {
      if (
        typeof version === 'string' &&
        (version.startsWith('workspace:') || version.startsWith('^') || version.startsWith('~') || version === 'latest')
      ) {
        // 尝试从 node_modules 读取实际版本
        let actualVersion = null;
        try {
          const depPkgPath = require.resolve(path.join(dep, 'package.json'), { paths: [path.dirname(pkgPath)] });
          const depPkg = JSON.parse(fs.readFileSync(depPkgPath, 'utf8'));
          actualVersion = depPkg.version;
        } catch (e) {
          console.warn(`无法获取 ${dep} 的实际版本，请手动处理: ${version}，文件: ${pkgPath}`);
        }
        if (actualVersion) {
          pkg[depType][dep] = actualVersion;
          changed = true;
          console.log(`已将 ${pkgPath} 中 ${depType} 的 ${dep} 从 ${version} 替换为 ${actualVersion}`);
        }
      }
    }
  });
  if (changed) {
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2));
    console.log(`已更新 ${pkgPath}`);
  }
}

const root = path.resolve(__dirname, '..');
const allPkgs = getAllPackageJsons(root);
for (const pkgPath of allPkgs) {
  // 跳过 node_modules 下的 package.json
  if (/node_modules[\\\/]/.test(pkgPath)) continue;
  lockDepsInPkg(pkgPath);
}
