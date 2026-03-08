#!/usr/bin/env node

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import https from 'https';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const fontDir = path.join(__dirname, 'src/assets/fonts');
const fontPath = path.join(fontDir, 'Inter-Regular.ttf');

// 使用可靠的 Inter 字体下载源
const fontUrls = [
  'https://github.com/rsms/inter/releases/latest/download/Inter-Regular.ttf',
  'https://raw.githubusercontent.com/rsms/inter/master/docs/font-files/Inter-Regular.ttf'
];

function log(msg, type = 'info') {
  const prefix = {
    info: 'ℹ️',
    success: '✅',
    error: '❌',
    fix: '🔧'
  }[type] || '';
  console.log(`${prefix} ${msg}`);
}

function downloadFont(url, index = 0) {
  return new Promise((resolve, reject) => {
    if (index >= fontUrls.length) {
      reject(new Error('所有下载源都失败了'));
      return;
    }

    const currentUrl = fontUrls[index];
    log(`尝试下载字体 (${index + 1}/${fontUrls.length}): ${currentUrl}`, 'fix');
    
    if (!fs.existsSync(fontDir)) {
      fs.mkdirSync(fontDir, { recursive: true });
    }

    const file = fs.createWriteStream(fontPath);
    
    const request = https.get(currentUrl, (res) => {
      if (res.statusCode === 302 || res.statusCode === 301) {
        // 跟随重定向
        const redirectUrl = res.headers.location;
        log(`检测到重定向: ${redirectUrl}`, 'info');
        file.close();
        fs.unlinkSync(fontPath);
        downloadFont(redirectUrl, index).then(resolve).catch(() => {
          // 重定向失败，尝试下一个源
          downloadFont(fontUrls[index + 1], index + 1).then(resolve).catch(reject);
        });
        return;
      }
      
      if (res.statusCode !== 200) {
        log(`下载失败，状态码: ${res.statusCode}`, 'error');
        file.close();
        fs.unlinkSync(fontPath);
        // 尝试下一个源
        downloadFont(fontUrls[index + 1], index + 1).then(resolve).catch(reject);
        return;
      }

      res.pipe(file);
      
      file.on('finish', () => {
        file.close();
        const stats = fs.statSync(fontPath);
        const sizeInKB = (stats.size / 1024).toFixed(2);
        
        if (stats.size < 50 * 1024) {
          log(`下载的文件太小 (${sizeInKB}KB)，可能不是有效字体文件`, 'error');
          fs.unlinkSync(fontPath);
          // 尝试下一个源
          downloadFont(fontUrls[index + 1], index + 1).then(resolve).catch(reject);
          return;
        }
        
        log(`字体下载完成: ${sizeInKB}KB`, 'success');
        resolve();
      });
    });

    request.on('error', (err) => {
      log(`下载出错: ${err.message}`, 'error');
      file.close();
      if (fs.existsSync(fontPath)) {
        fs.unlinkSync(fontPath);
      }
      // 尝试下一个源
      downloadFont(fontUrls[index + 1], index + 1).then(resolve).catch(reject);
    });

    request.setTimeout(10000, () => {
      log('下载超时', 'error');
      request.destroy();
      file.close();
      if (fs.existsSync(fontPath)) {
        fs.unlinkSync(fontPath);
      }
      // 尝试下一个源
      downloadFont(fontUrls[index + 1], index + 1).then(resolve).catch(reject);
    });
  });
}

async function main() {
  log('🚀 开始下载 Inter-Regular.ttf 字体文件');
  
  try {
    await downloadFont(fontUrls[0]);
    log('✅ 字体下载成功！现在可以重新启动服务器测试字体注册。', 'success');
  } catch (error) {
    log(`❌ 所有下载源都失败了: ${error.message}`, 'error');
    log('请手动下载 Inter-Regular.ttf 并放置到 src/assets/fonts/ 目录', 'info');
    log('下载地址: https://github.com/rsms/inter/releases/latest/download/Inter-Regular.ttf', 'info');
  }
}

main(); 