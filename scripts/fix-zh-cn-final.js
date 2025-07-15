#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../packages/uniswap/src/i18n/locales/translations/zh-CN.json');

console.log('🔧 Final fix for zh-CN.json...');

try {
  let content = fs.readFileSync(filePath, 'utf8');
  
  // 修复乱码字符
  content = content.replace(/\?/g, '');
  content = content.replace(/\uFFFD/g, '');
  
  // 修复缺失的引号 - 在每个值后面添加缺失的引号
  content = content.replace(/([^"])\s*,\s*$/gm, '$1",');
  
  // 修复字符串中的控制字符
  content = content.replace(/"([^"]*[\u0000-\u001F\u007F][^"]*)"/g, (match, str) => {
    const cleaned = str.replace(/[\u0000-\u001F\u007F]/g, '');
    return `"${cleaned}"`;
  });
  
  // 确保文件以 } 结尾
  if (!content.trim().endsWith('}')) {
    content = content.trim() + '\n}';
  }
  
  // 验证 JSON 格式
  JSON.parse(content);
  
  // 写回文件
  fs.writeFileSync(filePath, content, 'utf8');
  
  console.log('✅ zh-CN.json fixed successfully!');
  
} catch (error) {
  console.error('❌ Failed to fix zh-CN.json:', error.message);
  process.exit(1);
} 