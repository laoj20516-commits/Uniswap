// 一键优化前端生产配置脚本
// 用法：node scripts/optimize-production.js
const fs = require('fs');
const path = require('path');

// 1. 检查并建议代码分割
function checkCodeSplitting(pagesDir) {
  const files = fs.readdirSync(pagesDir).filter(f => f.endsWith('.tsx'));
  const report = [];
  files.forEach(f => {
    const content = fs.readFileSync(path.join(pagesDir, f), 'utf-8');
    if (!content.includes('React.lazy') && !content.includes('dynamic(')) {
      report.push(f);
    }
  });
  if (report.length) {
    console.log('建议为以下页面实现代码分割：');
    report.forEach(f => console.log('  -', f));
  } else {
    console.log('所有页面均已实现代码分割');
  }
}

// 2. 检查 homepage 字段
function checkHomepage(pkgPath) {
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
  if (!pkg.homepage || pkg.homepage === '/') {
    console.log('建议在 package.json 设置 homepage 字段为实际部署路径');
  } else {
    console.log('homepage 字段已设置:', pkg.homepage);
  }
}

// 3. 检查 .env.production
function checkEnv(envPath) {
  if (!fs.existsSync(envPath)) {
    console.log('.env.production 不存在');
    return;
  }
  const content = fs.readFileSync(envPath, 'utf-8');
  if (content.includes('localhost') || content.includes('127.0.0.1')) {
    console.log('警告：.env.production 中包含本地地址，请切换为线上 API');
  } else {
    console.log('.env.production 配置正常');
  }
}

// 4. 检查静态资源 hash
function checkStaticHash(buildDir) {
  const jsFiles = fs.readdirSync(buildDir).filter(f => f.endsWith('.js'));
  const noHash = jsFiles.filter(f => !/\.[a-f0-9]{8,}\./.test(f));
  if (noHash.length) {
    console.log('以下 JS 文件未带 hash，建议优化构建配置：');
    noHash.forEach(f => console.log('  -', f));
  } else {
    console.log('所有 JS 文件均已带 hash');
  }
}

// 5. 检查 gzip 文件
function checkGzip(buildDir) {
  const jsFiles = fs.readdirSync(buildDir).filter(f => f.endsWith('.js'));
  const gzFiles = fs.readdirSync(buildDir).filter(f => f.endsWith('.gz'));
  if (gzFiles.length < jsFiles.length) {
    console.log('建议为所有 JS 文件生成 gzip 压缩包，可运行 yarn gzip:build');
  } else {
    console.log('所有 JS 文件均已生成 gzip 压缩包');
  }
}

// 6. 检查依赖冗余
function checkDepcheck() {
  try {
    require('child_process').execSync('npx depcheck', { stdio: 'inherit' });
  } catch {
    console.log('请先安装 depcheck：yarn add -D depcheck');
  }
}

// 7. 生成部署说明
function genDeployDoc() {
  const doc = `# 自动化生产优化建议\n\n- 代码分割：建议所有大页面/组件使用 React.lazy 动态加载\n- 静态资源：所有 JS/CSS 文件名带 hash，支持强缓存\n- Gzip 压缩：建议所有 JS 生成 .gz 文件\n- homepage 字段：package.json 设置为实际部署路径\n- 环境变量：.env.production 不应包含本地地址\n- 依赖清理：定期运行 depcheck 移除未用依赖\n`;
  fs.writeFileSync(path.resolve(__dirname, '../DEPLOYMENT_AUTO.md'), doc);
  console.log('已生成 DEPLOYMENT_AUTO.md 部署优化说明');
}

// 执行所有检查
const pagesDir = path.resolve(__dirname, '../src/pages');
const pkgPath = path.resolve(__dirname, '../package.json');
const envPath = path.resolve(__dirname, '../.env.production');
const buildDir = path.resolve(__dirname, '../build/static/js');

console.log('--- 一键生产优化检查 ---');
checkCodeSplitting(pagesDir);
checkHomepage(pkgPath);
checkEnv(envPath);
checkStaticHash(buildDir);
checkGzip(buildDir);
checkDepcheck();
genDeployDoc();
