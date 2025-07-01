const fs = require('fs');
const path = require('path');
const glob = require('glob');

// 已发布的包映射
const publishedPackages = {
  '@laotl5342/sdk-core': '@laotl5342/sdk-core',
  '@laotl5342/v2-sdk': '@laotl5342/v2-sdk',
  '@laotl5342/v3-sdk': '@laotl5342/v3-sdk',
  '@laotl5342/uniswapx-sdk': '@laotl5342/uniswapx-sdk',
  '@laotl5342/universal-router-sdk': '@laotl5342/universal-router-sdk',
  '@laotl5342/swap-router-contracts': '@laotl5342/swap-router-contracts',
  '@laotl5342/v2-core': '@laotl5342/v2-core',
  '@laotl5342/v3-core': '@laotl5342/v3-core',
  '@laotl5342/v3-periphery': '@laotl5342/v3-periphery',
  '@laotl5342/v3-staker': '@laotl5342/v3-staker',
  '@laotl5342/permit2': '@laotl5342/permit2',
  '@laotl5342/permit2-sdk': '@laotl5342/permit2-sdk',
  '@laotl5342/token-lists': '@laotl5342/token-lists',
  '@laotl5342/default-token-list': '@laotl5342/default-token-list',
  '@laotl5342/token-list-bridge-utils': '@laotl5342/token-list-bridge-utils',
  '@laotl5342/merkle-distributor': '@laotl5342/merkle-distributor',
  '@laotl5342/snapshot-gas-cost': '@laotl5342/snapshot-gas-cost',
  '@laotl5342/lib': '@laotl5342/lib',
  '@laotl5342/interface': '@laotl5342/interface'
};

// 文件类型扩展名
const fileExtensions = ['js', 'ts', 'jsx', 'tsx', 'json', 'md'];

// 排除的目录
const excludeDirs = [
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.next',
  '.turbo'
];

function shouldProcessFile(filePath) {
  const ext = path.extname(filePath).toLowerCase().slice(1);
  return fileExtensions.includes(ext);
}

function shouldExcludePath(filePath) {
  return excludeDirs.some(dir => filePath.includes(`/${dir}/`) || filePath.includes(`\\${dir}\\`));
}

function replaceImports(content, filePath) {
  let modified = false;
  let newContent = content;

  // 替换 import 语句
  for (const [oldPackage, newPackage] of Object.entries(publishedPackages)) {
    const oldPattern = new RegExp(`(['"])${oldPackage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'g');
    if (oldPattern.test(newContent)) {
      newContent = newContent.replace(oldPattern, `$1${newPackage}$1`);
      modified = true;
      console.log(`  ✅ ${filePath}: ${oldPackage} -> ${newPackage}`);
    }
  }

  // 替换 require 语句
  for (const [oldPackage, newPackage] of Object.entries(publishedPackages)) {
    const oldPattern = new RegExp(`require\\((['"])${oldPackage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1\\)`, 'g');
    if (oldPattern.test(newContent)) {
      newContent = newContent.replace(oldPattern, `require($1${newPackage}$1)`);
      modified = true;
      console.log(`  ✅ ${filePath}: require(${oldPackage}) -> require(${newPackage})`);
    }
  }

  return { modified, newContent };
}

function processFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    const { modified, newContent } = replaceImports(content, filePath);

    if (modified) {
      fs.writeFileSync(filePath, newContent, 'utf8');
      return true;
    }
    return false;
  } catch (error) {
    console.error(`  ❌ 处理文件失败: ${filePath}`, error.message);
    return false;
  }
}

function main() {
  console.log('🔧 开始批量修复已发布包的引用...\n');

  let totalFiles = 0;
  let modifiedFiles = 0;

  // 获取所有需要处理的文件
  const patterns = fileExtensions.map(ext => `**/*.${ext}`);

  patterns.forEach(pattern => {
    const files = glob.sync(pattern, {
      ignore: excludeDirs.map(dir => `**/${dir}/**`),
      absolute: true
    });

    files.forEach(filePath => {
      if (shouldProcessFile(filePath) && !shouldExcludePath(filePath)) {
        totalFiles++;
        if (processFile(filePath)) {
          modifiedFiles++;
        }
      }
    });
  });

  console.log(`\n📊 修复完成:`);
  console.log(`   - 总文件数: ${totalFiles}`);
  console.log(`   - 修改文件数: ${modifiedFiles}`);
  console.log(`   - 已发布包数量: ${Object.keys(publishedPackages).length}`);

  console.log(`\n📦 已修复的包:`);
  Object.entries(publishedPackages).forEach(([oldPkg, newPkg]) => {
    console.log(`   ${oldPkg} -> ${newPkg}`);
  });
}

if (require.main === module) {
  main();
}

module.exports = { publishedPackages, replaceImports };
