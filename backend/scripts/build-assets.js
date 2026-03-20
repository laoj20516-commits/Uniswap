const fs = require('fs');
const path = require('path');

// 复制目录的递归函数
function copyDir(src, dest) {
  // 创建目标目录
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
    console.log('📁 创建目录:', dest);
  }

  // 读取源目录
  const entries = fs.readdirSync(src, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);

    if (entry.isDirectory()) {
      // 递归复制子目录
      copyDir(srcPath, destPath);
    } else {
      // 复制文件
      fs.copyFileSync(srcPath, destPath);
      console.log('📄 复制文件:', entry.name);
    }
  }
}

// 需要复制的静态资源目录
const staticDirs = [
  { src: 'src/assets', dest: 'dist/assets' },
  { src: 'src/public', dest: 'dist/public' },
  { src: 'public', dest: 'dist/public' }
];

// 需要复制的单个文件（后端统一只从 .env.defaults 获取，复制 repo 根目录的 .env.defaults 到 dist）
const staticFiles = [
  { src: 'package.json', dest: 'dist/package.json' },
  { src: 'yarn.lock', dest: 'dist/yarn.lock' },
  { src: '../.env.defaults', dest: 'dist/.env.defaults' }
];

console.log('🚀 开始复制静态资源...');

// 复制目录
for (const dir of staticDirs) {
  const srcPath = path.join(__dirname, '..', dir.src);
  const destPath = path.join(__dirname, '..', dir.dest);
  
  if (fs.existsSync(srcPath)) {
    console.log(`📁 复制目录: ${dir.src} -> ${dir.dest}`);
    copyDir(srcPath, destPath);
  } else {
    console.log(`⚠️ 目录不存在: ${dir.src}`);
  }
}

// 复制文件
for (const file of staticFiles) {
  const srcPath = path.join(__dirname, '..', file.src);
  const destPath = path.join(__dirname, '..', file.dest);
  
  if (fs.existsSync(srcPath)) {
    // 确保目标目录存在
    const destDir = path.dirname(destPath);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    
    fs.copyFileSync(srcPath, destPath);
    console.log(`📄 复制文件: ${file.src} -> ${file.dest}`);
  } else {
    console.log(`⚠️ 文件不存在: ${file.src}`);
  }
}

console.log('✅ 静态资源复制完成！'); 