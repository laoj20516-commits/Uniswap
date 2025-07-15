#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

const filePath = path.join(__dirname, '../packages/uniswap/src/i18n/locales/translations/zh-CN.json');

console.log('🔧 Fixing zh-CN.json...');

try {
  // 读取文件内容
  let content = fs.readFileSync(filePath, 'utf8');
  
  // 修复常见的乱码字符
  content = content.replace(/\?/g, '');
  content = content.replace(/\uFFFD/g, '');
  
  // 清理控制字符（保留换行和制表符）
  content = content.replace(/[\u0000-\u001F\u007F]/g, ch => {
    if (ch === '\n' || ch === '\t') return ch;
    return '';
  });
  
  // 修复缺少引号的问题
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
  
  // 如果JSON解析失败，尝试更激进的修复
  try {
    console.log('🔄 Trying aggressive fix...');
    
    let content = fs.readFileSync(filePath, 'utf8');
    
    // 移除所有可能的控制字符
    content = content.replace(/[\u0000-\u001F\u007F-\u009F]/g, '');
    
    // 修复乱码字符
    content = content.replace(/[^\x20-\x7E\u4E00-\u9FFF\u3400-\u4DBF\u20000-\u2A6DF\u2A700-\u2B73F\u2B740-\u2B81F\u2B820-\u2CEAF\uF900-\uFAFF\u2F800-\u2FA1F]/g, '');
    
    // 确保JSON结构完整
    if (!content.includes('{')) content = '{' + content;
    if (!content.includes('}')) content = content + '}';
    
    // 验证 JSON 格式
    JSON.parse(content);
    
    // 写回文件
    fs.writeFileSync(filePath, content, 'utf8');
    
    console.log('✅ zh-CN.json fixed with aggressive approach!');
    
  } catch (secondError) {
    console.error('❌ Aggressive fix also failed:', secondError.message);
    process.exit(1);
  }
} 