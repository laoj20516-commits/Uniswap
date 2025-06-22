// 自动生成 gzip 压缩构建产物脚本
// 用法：node gzip-build.js
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const buildDir = path.resolve(__dirname, 'build/static/js');

function gzipFile(filePath) {
  const gzPath = filePath + '.gz';
  const fileContents = fs.readFileSync(filePath);
  const gzipped = zlib.gzipSync(fileContents);
  fs.writeFileSync(gzPath, gzipped);
  console.log(`Gzipped: ${path.basename(filePath)} -> ${path.basename(gzPath)}`);
}

if (!fs.existsSync(buildDir)) {
  console.error('build/static/js 目录不存在');
  process.exit(1);
}

const files = fs.readdirSync(buildDir).filter(f => f.endsWith('.js'));
files.forEach(f => gzipFile(path.join(buildDir, f)));
console.log('所有 JS 文件已生成 .gz 压缩包');
