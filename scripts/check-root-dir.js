#!/usr/bin/env node

const path = require('path');
const fs = require('fs');

// 获取当前工作目录
const cwd = process.cwd();

// 检查是否在根目录（通过查找 package.json 和 turbo.json）
const isRootDir = () => {
  const packageJsonPath = path.join(cwd, 'package.json');
  const turboJsonPath = path.join(cwd, 'turbo.json');
  
  return fs.existsSync(packageJsonPath) && fs.existsSync(turboJsonPath);
};

// 检查是否在子包目录
const isInSubPackage = () => {
  const parentDir = path.dirname(cwd);
  const parentPackageJson = path.join(parentDir, 'package.json');
  const parentTurboJson = path.join(parentDir, 'turbo.json');
  
  return fs.existsSync(parentPackageJson) && fs.existsSync(parentTurboJson);
};

if (!isRootDir()) {
  if (isInSubPackage()) {
    console.error('❌ 错误：请在项目根目录下执行此命令！');
    console.error(`   当前目录: ${cwd}`);
    console.error(`   根目录: ${path.dirname(cwd)}`);
    console.error('');
    console.error('💡 解决方案：');
    console.error('   cd .. && yarn install  # 回到根目录执行');
    process.exit(1);
  } else {
    console.error('❌ 错误：当前目录不是有效的项目目录！');
    process.exit(1);
  }
}

console.log('✅ 根目录检查通过'); 