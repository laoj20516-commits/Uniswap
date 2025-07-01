// 批量替换所有 package.json 中的 @uniswap/xxx 依赖为 fork 包名或仓库地址，并生成依赖清单
// 用法：node scripts/replaceUniswapDepsWithFork.js <your-scope-or-git-url>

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

function replaceDeps(obj, forkRule, replaced) {
  ['dependencies', 'devDependencies', 'peerDependencies', 'resolutions'].forEach(depType => {
    if (!obj[depType]) return;
    for (const dep of Object.keys(obj[depType])) {
      if (dep.startsWith('@uniswap/')) {
        const forked = forkRule(dep);
        replaced.push({
          old: dep,
          new: forked,
          version: obj[depType][dep]
        });
        obj[depType][forked] = obj[depType][dep];
        delete obj[depType][dep];
      }
    }
  });
}

function main() {
  const forkArg = process.argv[2];
  if (!forkArg) {
    console.error('请指定 fork 包前缀（如 @your-org/）或 git 仓库 url 前缀');
    process.exit(1);
  }
  // forkArg: "@your-org/" 或 "git+https://github.com/your-org/"
  const forkRule = dep => {
    if (forkArg.startsWith('@')) {
      return dep.replace('@uniswap/', forkArg);
    } else if (forkArg.startsWith('git+')) {
      // 例如 git+https://github.com/your-org/sdk-core.git
      const name = dep.replace('@uniswap/', '');
      return `${forkArg}${name}.git`;
    } else {
      return dep; // 不替换
    }
  };
  const root = path.resolve(__dirname, '..');
  const allPkgs = getAllPackageJsons(root);
  const replaced = [];
  for (const pkgPath of allPkgs) {
    let obj;
    try {
      obj = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    } catch (e) {
      console.warn('跳过无法解析的文件:', pkgPath);
      continue;
    }
    replaceDeps(obj, forkRule, replaced);
    fs.writeFileSync(pkgPath, JSON.stringify(obj, null, 2));
  }
  // 生成依赖清单
  const outPath = path.join(root, 'forked-uniswap-deps.json');
  fs.writeFileSync(outPath, JSON.stringify(replaced, null, 2));
  console.log('已批量替换并生成依赖清单:', outPath);
}

main();
