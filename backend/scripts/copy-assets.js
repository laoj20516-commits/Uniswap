const fs = require('fs');
const path = require('path');

// 复制目录的递归函数
function copyDir(src, dest) {
  // 创建目标目录
  if (!fs.existsSync(dest)) {
    fs.mkdirSync(dest, { recursive: true });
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
    }
  }
}

// 源目录和目标目录
const srcAssetsDir = path.join(__dirname, '../src/assets');
const distAssetsDir = path.join(__dirname, '../dist/assets');

// 检查源目录是否存在
if (fs.existsSync(srcAssetsDir)) {
  console.log('📁 复制 assets 目录...');
  copyDir(srcAssetsDir, distAssetsDir);
  console.log('✅ assets 目录复制完成:', distAssetsDir);
} else {
  console.log('⚠️ 源 assets 目录不存在:', srcAssetsDir);
} 