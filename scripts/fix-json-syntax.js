#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// 常见 JSON 错误修复
function fixJsonContent(content) {
  let fixed = content;

  // 修复缺少结尾引号的问题
  fixed = fixed.replace(/([^"])\s*,\s*$/gm, '$1",');

  // 修复缺少逗号的问题
  fixed = fixed.replace(/"\s*\n\s*"/g, '",\n  "');

  // 移除可能的合并冲突标记
  fixed = fixed.replace(/<<<<<<<.*?\n.*?\n=======\n.*?\n>>>>>>>.*?\n/g, '');
  fixed = fixed.replace(/<<<<<<<.*?\n.*?\n>>>>>>>.*?\n/g, '');

    // 修复常见的乱码字符
  fixed = fixed.replace(/\?/g, '');
  fixed = fixed.replace(/\uFFFD/g, '');
  
  // 清理控制字符（保留换行和制表符）
  fixed = fixed.replace(/[\u0000-\u001F\u007F]/g, ch => {
    if (ch === '\n' || ch === '\t') return ch;
    console.log(`🧹 Cleaned control character at position ${fixed.indexOf(ch)}`);
    return '';
  });

  // 确保文件以 } 结尾
  if (!fixed.trim().endsWith('}')) {
    fixed = fixed.trim() + '\n}';
  }

  return fixed;
}

// 修复单个 JSON 文件
function fixJsonFile(filePath) {
  try {
    console.log(`🔧 Fixing: ${path.relative(process.cwd(), filePath)}`);

    const content = fs.readFileSync(filePath, 'utf8');
    const fixed = fixJsonContent(content);

    // 验证修复后的内容是否为有效 JSON
    JSON.parse(fixed);

    // 写回文件
    fs.writeFileSync(filePath, fixed, 'utf8');
    console.log(`✅ Fixed: ${path.relative(process.cwd(), filePath)}`);

    return { success: true, file: filePath };
  } catch (error) {
    console.log(`❌ Failed to fix: ${path.relative(process.cwd(), filePath)}`);
    console.log(`   Error: ${error.message}`);
    return { success: false, file: filePath, error: error.message };
  }
}

// 主函数
function main() {
  console.log('🔧 Auto-fixing JSON syntax errors...\n');

  const translationDir = path.join(__dirname, '../packages/uniswap/src/i18n/locales/translations');
  const jsonFiles = fs.readdirSync(translationDir)
    .filter(file => file.endsWith('.json'))
    .map(file => path.join(translationDir, file));

  const results = [];

  for (const file of jsonFiles) {
    const result = fixJsonFile(file);
    results.push(result);
  }

  console.log(`\n📊 Summary:`);
  console.log(`   Total files: ${jsonFiles.length}`);
  console.log(`   Fixed: ${results.filter(r => r.success).length}`);
  console.log(`   Failed: ${results.filter(r => !r.success).length}`);

  if (results.some(r => !r.success)) {
    console.log('\n⚠️  Some files could not be auto-fixed. Please check them manually.');
    process.exit(1);
  } else {
    console.log('\n🎉 All JSON files have been fixed!');
  }
}

if (require.main === module) {
  main();
}

module.exports = { fixJsonContent, fixJsonFile };
