// 自动分析前端 build 目录 bundle 体积
// 用法：node analyze-bundle.js

const fs = require('fs');
const path = require('path');

const buildDir = path.resolve(__dirname, 'build/static/js');

function getFileSize(filePath) {
  const stats = fs.statSync(filePath);
  return stats.size;
}

function formatSize(bytes) {
  if (bytes > 1024 * 1024) return (bytes / 1024 / 1024).toFixed(2) + ' MB';
  if (bytes > 1024) return (bytes / 1024).toFixed(2) + ' KB';
  return bytes + ' B';
}

function analyze() {
  if (!fs.existsSync(buildDir)) {
    console.error('build/static/js 目录不存在');
    process.exit(1);
  }
  const files = fs.readdirSync(buildDir).filter(f => f.endsWith('.js'));
  const report = files.map(f => {
    const size = getFileSize(path.join(buildDir, f));
    return { file: f, size, sizeText: formatSize(size) };
  }).sort((a, b) => b.size - a.size);

  console.log('前端 JS Bundle 体积分析:');
  report.forEach(r => {
    console.log(`${r.file.padEnd(40)} ${r.sizeText}`);
  });
  const total = report.reduce((sum, r) => sum + r.size, 0);
  console.log(`\n总 JS 体积: ${formatSize(total)}`);
}

analyze();
