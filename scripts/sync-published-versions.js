const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

// 已发布包的版本映射
const publishedVersions = {
  '@laotl5342/sdk-core': '4.2.0',
  '@laotl5342/v2-sdk': '4.15.2',
  '@laotl5342/v3-sdk': '3.11.0',
  '@laotl5342/permit2-sdk': '1.3.0',
  '@laotl5342/uniswapx-sdk': '3.0.0-beta.7',
  '@laotl5342/universal-router-sdk': '4.19.5',
  '@laotl5342/v2-core': '1.0.1',
  '@laotl5342/v3-core': '1.0.1',
  '@laotl5342/v3-periphery': '1.4.4',
  '@laotl5342/v3-staker': '1.0.2',
  '@laotl5342/permit2': '1.0.0',
  '@laotl5342/token-lists': '1.0.0-beta.34',
  '@laotl5342/default-token-list': '11.19.0',
  '@laotl5342/token-list-bridge-utils': '2.10.0',
  '@laotl5342/merkle-distributor': '1.0.1',
  '@laotl5342/snapshot-gas-cost': '1.0.0',
  '@laotl5342/lib': '4.0.1-alpha',
  '@laotl5342/interface': '1.0.0',
  '@laotl5342/router-sdk': '2.0.2',
  '@laotl5342/swap-router-contracts': '1.1.0',
  '@laotl5342/ethers-rs-mobile': '0.0.5'
};

function getNpmVersion(packageName) {
  try {
    const version = execSync(`npm view ${packageName} version`, { encoding: 'utf8' }).trim();
    return version;
  } catch (error) {
    console.log(`  ⚠️  ${packageName} 未找到已发布版本`);
    return null;
  }
}

function updatePackageJson(packageJsonPath, updates) {
  try {
    const content = fs.readFileSync(packageJsonPath, 'utf8');
    const packageJson = JSON.parse(content);
    let modified = false;

    // 更新 dependencies
    if (packageJson.dependencies) {
      for (const [pkg, version] of Object.entries(updates)) {
        if (packageJson.dependencies[pkg] && packageJson.dependencies[pkg] !== version) {
          console.log(`  📦 ${packageJsonPath}: ${pkg} ${packageJson.dependencies[pkg]} -> ${version}`);
          packageJson.dependencies[pkg] = version;
          modified = true;
        }
      }
    }

    // 更新 devDependencies
    if (packageJson.devDependencies) {
      for (const [pkg, version] of Object.entries(updates)) {
        if (packageJson.devDependencies[pkg] && packageJson.devDependencies[pkg] !== version) {
          console.log(`  📦 ${packageJsonPath}: ${pkg} ${packageJson.devDependencies[pkg]} -> ${version}`);
          packageJson.devDependencies[pkg] = version;
          modified = true;
        }
      }
    }

    if (modified) {
      fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2) + '\n');
      return true;
    }
    return false;
  } catch (error) {
    console.error(`  ❌ 处理文件失败: ${packageJsonPath}`, error.message);
    return false;
  }
}

function findPackageJsonFiles() {
  const packageJsonFiles = [];

  // 查找所有 package.json 文件
  const patterns = [
    'package.json',
    'apps/*/package.json',
    'packages/*/package.json',
    'scripts/package.json'
  ];

  patterns.forEach(pattern => {
    const files = require('glob').sync(pattern);
    files.forEach(file => {
      if (fs.existsSync(file)) {
        packageJsonFiles.push(file);
      }
    });
  });

  return packageJsonFiles;
}

function main() {
  console.log('🔄 开始同步已发布包的版本...\n');

  // 获取最新的已发布版本
  const latestVersions = {};
  for (const [pkg, defaultVersion] of Object.entries(publishedVersions)) {
    const npmVersion = getNpmVersion(pkg);
    latestVersions[pkg] = npmVersion || defaultVersion;
  }

  console.log('\n📋 已发布版本列表:');
  Object.entries(latestVersions).forEach(([pkg, version]) => {
    console.log(`   ${pkg}: ${version}`);
  });

  // 查找所有 package.json 文件
  const packageJsonFiles = findPackageJsonFiles();
  console.log(`\n🔍 找到 ${packageJsonFiles.length} 个 package.json 文件`);

  let updatedFiles = 0;
  packageJsonFiles.forEach(file => {
    if (updatePackageJson(file, latestVersions)) {
      updatedFiles++;
    }
  });

  console.log(`\n✅ 同步完成:`);
  console.log(`   - 检查文件数: ${packageJsonFiles.length}`);
  console.log(`   - 更新文件数: ${updatedFiles}`);
  console.log(`   - 已发布包数: ${Object.keys(latestVersions).length}`);

  if (updatedFiles > 0) {
    console.log('\n💡 建议执行以下命令重新安装依赖:');
    console.log('   yarn install');
  }
}

if (require.main === module) {
  main();
}

module.exports = { publishedVersions, updatePackageJson };
