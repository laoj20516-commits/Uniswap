#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// 加载配置
const config = JSON.parse(fs.readFileSync('./scripts/dependency-config.json', 'utf8'));

function checkPackageJson(filePath) {
  if (!fs.existsSync(filePath)) {
    return { file: filePath, status: 'missing', issues: [] };
  }

  const content = fs.readFileSync(filePath, 'utf8');
  const packageJson = JSON.parse(content);
  const issues = [];

  // 检查 dependencies
  if (packageJson.dependencies) {
    for (const [pkg, expectedVersion] of Object.entries(config.versions)) {
      if (packageJson.dependencies[pkg]) {
        const currentVersion = packageJson.dependencies[pkg];
        if (currentVersion !== expectedVersion) {
          issues.push({
            type: 'version_mismatch',
            package: pkg,
            current: currentVersion,
            expected: expectedVersion,
            section: 'dependencies'
          });
        }
      }
    }
  }

  // 检查 devDependencies
  if (packageJson.devDependencies) {
    for (const [pkg, expectedVersion] of Object.entries(config.versions)) {
      if (packageJson.devDependencies[pkg]) {
        const currentVersion = packageJson.devDependencies[pkg];
        if (currentVersion !== expectedVersion) {
          issues.push({
            type: 'version_mismatch',
            package: pkg,
            current: currentVersion,
            expected: expectedVersion,
            section: 'devDependencies'
          });
        }
      }
    }
  }

  return {
    file: filePath,
    status: issues.length === 0 ? 'consistent' : 'inconsistent',
    issues
  };
}

function main() {
  console.log('🔍 检查 @laotl5342 包版本一致性...\n');

  const results = config.packageFiles.map(checkPackageJson);
  let totalIssues = 0;
  let consistentFiles = 0;

  for (const result of results) {
    if (result.status === 'missing') {
      console.log(`❌ 文件不存在: ${result.file}`);
      continue;
    }

    if (result.status === 'consistent') {
      console.log(`✅ ${result.file}`);
      consistentFiles++;
    } else {
      console.log(`❌ ${result.file}`);
      for (const issue of result.issues) {
        console.log(`   ${issue.package}: ${issue.current} -> ${issue.expected} (${issue.section})`);
        totalIssues++;
      }
    }
  }

  console.log(`\n📊 检查结果:`);
  console.log(`   ✅ 一致的文件: ${consistentFiles}`);
  console.log(`   ❌ 不一致的文件: ${results.length - consistentFiles}`);
  console.log(`   🔧 需要修复的问题: ${totalIssues}`);

  if (totalIssues > 0) {
    console.log(`\n💡 运行以下命令来修复版本不一致:`);
    console.log(`   yarn sync:deps`);
    console.log(`   # 或者`);
    console.log(`   node scripts/sync-dependencies.js`);
    process.exit(1);
  } else {
    console.log(`\n🎉 所有依赖版本都是一致的!`);
  }
}

if (require.main === module) {
  main();
}

module.exports = { checkPackageJson };
