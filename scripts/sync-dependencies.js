#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// 定义统一的版本号
const VERSIONS = {
  '@laotl5342/lib': '4.0.1-alpha',
  '@laotl5342/sdk-core': '4.2.0',
  '@laotl5342/v3-sdk': '3.25.2',
  '@laotl5342/uniswapx-sdk': '3.0.0-beta.7',
  '@laotl5342/universal-router-sdk': '4.19.5',
  '@laotl5342/router-sdk': '2.11.2',
  '@laotl5342/v2-sdk': '4.15.2',
  '@laotl5342/ethers-rs-mobile': '0.0.5',
  '@laotl5342/merkle-distributor': '1.0.0',
  '@laotl5342/permit2-sdk': '1.3.0',
  '@laotl5342/token-lists': '1.0.0',
  '@laotl5342/token-list-bridge-utils': '1.0.0',
  '@laotl5342/v2-core': '1.0.1',
  '@laotl5342/v3-core': '1.0.1',
  '@laotl5342/v3-periphery': '1.4.4',
  '@laotl5342/v3-staker': '1.0.2',
  '@laotl5342/analytics': '1.0.0',
  '@laotl5342/analytics-events': '1.0.0',
  '@laotl5342/client-explore': '1.0.0',
  '@laotl5342/client-pools': '1.0.0',
  '@laotl5342/client-embeddedwallet': '1.0.0',
  '@laotl5342/client-search': '1.0.0',
  '@laotl5342/default-token-list': '1.0.0',
  '@laotl5342/eslint-config': '1.0.0',

  '@laotl5342/wallet': '1.0.0',
  '@laotl5342/utilities': '1.0.0',
  '@laotl5342/ui': '1.0.0',
  '@laotl5342/uniswap': '1.0.0',
};

// 需要同步的 package.json 文件
const PACKAGE_FILES = [
  'package.json',
  'apps/web/package.json',
  'apps/mobile/package.json',
  'apps/extension/package.json',
  'packages/uniswap-lib/package.json',
  'packages/v3-sdk/package.json',
  'packages/uniswapx-sdk/package.json',
  'packages/wallet/package.json',
  'packages/utilities/package.json',
  'packages/ui/package.json',
  'packages/uniswap/package.json',
];

function updatePackageJson(filePath) {
  if (!fs.existsSync(filePath)) {
    console.log(`跳过不存在的文件: ${filePath}`);
    return false;
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const packageJson = JSON.parse(content);
  let updated = false;

  // 更新 dependencies
  if (packageJson.dependencies) {
    for (const [pkg, version] of Object.entries(VERSIONS)) {
      if (packageJson.dependencies[pkg]) {
        const currentVersion = packageJson.dependencies[pkg];
        if (currentVersion !== version) {
          console.log(`${filePath}: ${pkg} ${currentVersion} -> ${version}`);
          packageJson.dependencies[pkg] = version;
          updated = true;
        }
      }
    }
  }

  // 更新 devDependencies
  if (packageJson.devDependencies) {
    for (const [pkg, version] of Object.entries(VERSIONS)) {
      if (packageJson.devDependencies[pkg]) {
        const currentVersion = packageJson.devDependencies[pkg];
        if (currentVersion !== version) {
          console.log(`${filePath}: ${pkg} ${currentVersion} -> ${version} (devDependencies)`);
          packageJson.devDependencies[pkg] = version;
          updated = true;
        }
      }
    }
  }

  if (updated) {
    fs.writeFileSync(filePath, JSON.stringify(packageJson, null, 2) + '\n');
    console.log(`✅ 已更新: ${filePath}`);
    return true;
  } else {
    console.log(`⏭️  无需更新: ${filePath}`);
    return false;
  }
}

function main() {
  console.log('🔄 开始同步 @laotl5342 包版本...\n');

  let updatedCount = 0;
  for (const file of PACKAGE_FILES) {
    if (updatePackageJson(file)) {
      updatedCount++;
    }
  }

  console.log(`\n📊 同步完成! 更新了 ${updatedCount} 个文件`);

  if (updatedCount > 0) {
    console.log('\n💡 建议执行以下命令来更新依赖:');
    console.log('  yarn install');
    console.log('  # 或者');
    console.log('  npm install');
  }
}

if (require.main === module) {
  main();
}

module.exports = { VERSIONS, updatePackageJson };
