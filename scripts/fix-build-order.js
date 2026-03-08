#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

console.log('🔍 诊断构建顺序问题...');

// 检查关键路径
const rootDir = path.join(__dirname, '..');
const webBuildPath = path.join(rootDir, 'apps/web/build');
const backendPublicWebPath = path.join(rootDir, 'backend/public/web');

console.log('📁 路径检查:');
console.log('  根目录:', rootDir);
console.log('  前端构建目录:', webBuildPath);
console.log('  后端静态文件目录:', backendPublicWebPath);

// 检查前端构建目录
if (fs.existsSync(webBuildPath)) {
  console.log('✅ 前端构建目录存在');
  const files = fs.readdirSync(webBuildPath);
  console.log(`   包含 ${files.length} 个文件/目录`);
  
  // 检查关键文件
  const keyFiles = ['index.html', 'static', 'asset-manifest.json'];
  for (const file of keyFiles) {
    const filePath = path.join(webBuildPath, file);
    if (fs.existsSync(filePath)) {
      console.log(`   ✅ ${file} 存在`);
    } else {
      console.log(`   ❌ ${file} 缺失`);
    }
  }
} else {
  console.log('❌ 前端构建目录不存在');
  console.log('💡 需要先构建前端应用');
}

// 检查服务器静态文件目录
if (fs.existsSync(backendPublicWebPath)) {
  console.log('✅ 后端静态文件目录存在');
  const files = fs.readdirSync(backendPublicWebPath);
  console.log(`   包含 ${files.length} 个文件/目录`);
} else {
  console.log('❌ 后端静态文件目录不存在');
}

// 检查 Turbo 配置
const turboConfigPath = path.join(rootDir, 'turbo.json');
if (fs.existsSync(turboConfigPath)) {
  console.log('✅ Turbo 配置文件存在');
  const turboConfig = JSON.parse(fs.readFileSync(turboConfigPath, 'utf8'));
  
  if (turboConfig.tasks && turboConfig.tasks['backend#build']) {
    console.log('✅ backend#build 任务配置存在');
    const backendTask = turboConfig.tasks['backend#build'];
    if (backendTask.dependsOn && backendTask.dependsOn.includes('@uniswap/interface#build')) {
      console.log('✅ backend 依赖 @uniswap/interface 配置正确');
    } else {
      console.log('❌ backend 依赖配置缺失');
    }
  } else {
    console.log('❌ backend#build 任务配置缺失');
  }
} else {
  console.log('❌ Turbo 配置文件不存在');
}

// 检查 package.json 依赖
const backendPackagePath = path.join(rootDir, 'backend/package.json');
if (fs.existsSync(backendPackagePath)) {
  console.log('✅ backend/package.json 存在');
  const backendPackage = JSON.parse(fs.readFileSync(backendPackagePath, 'utf8'));
  
  if (backendPackage.dependencies && backendPackage.dependencies['@laotl5342/interface']) {
    console.log('✅ backend 依赖 @uniswap/interface 配置正确');
  } else {
    console.log('❌ backend 缺少 @uniswap/interface 依赖');
  }
} else {
  console.log('❌ backend/package.json 不存在');
}

console.log('\n🔧 修复建议:');

if (!fs.existsSync(webBuildPath)) {
  console.log('1. 构建前端应用:');
  console.log('   cd apps/web && npm run build');
  console.log('   或者: npx turbo build --filter=@uniswap/interface');
}

if (!fs.existsSync(backendPublicWebPath)) {
  console.log('2. 复制前端构建文件:');
  console.log('   cd backend && npm run copy-web');
  console.log('   或者: npx turbo build --filter=backend');
}

console.log('\n3. 验证构建顺序:');
console.log('   npx turbo build --dry-run --graph');

console.log('\n4. 完整构建:');
console.log('   npx turbo build --filter=backend'); 