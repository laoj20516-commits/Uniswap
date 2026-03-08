const https = require('https');
const fs = require('fs');
const path = require('path');

// 使用更可靠的 CDN 链接
const FONT_URL = 'https://fonts.gstatic.com/s/inter/v12/UcCO3FwrK3iLTeHuS_fvQtMwCp50KnMw2boKoduKmMEVuLyfAZ9hiA.woff2';
const FONT_DIR = path.join(__dirname, '../src/assets/fonts');
const FONT_PATH = path.join(FONT_DIR, 'Inter-Regular.ttf');

function ensureDirSync(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
    console.log('已创建目录:', dir);
  }
}

function downloadFont(url, dest, cb) {
  const file = fs.createWriteStream(dest);
  https.get(url, (response) => {
    if (response.statusCode !== 200) {
      cb(new Error('字体下载失败，状态码: ' + response.statusCode));
      return;
    }
    response.pipe(file);
    file.on('finish', () => {
      file.close(cb);
    });
  }).on('error', (err) => {
    fs.unlink(dest, () => {});
    cb(err);
  });
}

ensureDirSync(FONT_DIR);
console.log('开始下载 Inter-Regular.ttf ...');
downloadFont(FONT_URL, FONT_PATH, (err) => {
  if (err) {
    console.error('❌ 字体下载失败:', err.message);
  } else {
    console.log('✅ Inter-Regular.ttf 下载完成，已保存到:', FONT_PATH);
  }
}); 