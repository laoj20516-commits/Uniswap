#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// 检查 JSON 文件语法
function checkJsonFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    JSON.parse(content);
    return { valid: true, file: filePath };
  } catch (error) {
    return {
      valid: false,
      file: filePath,
      error: error.message,
      line: error.message.match(/position (\d+)/)?.[1] || 'unknown'
    };
  }
}

// 递归查找所有 JSON 文件
function findJsonFiles(dir, files = []) {
  const items = fs.readdirSync(dir);

  for (const item of items) {
    const fullPath = path.join(dir, item);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory() && !item.startsWith('.') && item !== 'node_modules') {
      findJsonFiles(fullPath, files);
    } else if (item.endsWith('.json')) {
      files.push(fullPath);
    }
  }

  return files;
}

// 主函数
function main() {
  console.log('🔍 Checking JSON syntax...\n');

  const translationDir = path.join(__dirname, '../packages/uniswap/src/i18n/locales/translations');
  const jsonFiles = findJsonFiles(translationDir);

  let hasErrors = false;
  const results = [];

  for (const file of jsonFiles) {
    const result = checkJsonFile(file);
    results.push(result);

    if (!result.valid) {
      hasErrors = true;
      console.log(`❌ ${path.relative(process.cwd(), file)}`);
      console.log(`   Error: ${result.error}\n`);
    } else {
      console.log(`✅ ${path.relative(process.cwd(), file)}`);
    }
  }

  console.log(`\n📊 Summary:`);
  console.log(`   Total files: ${jsonFiles.length}`);
  console.log(`   Valid: ${results.filter(r => r.valid).length}`);
  console.log(`   Invalid: ${results.filter(r => !r.valid).length}`);

  if (hasErrors) {
    console.log('\n🚨 JSON syntax errors found! Please fix them before committing.');
  } else {
    console.log('\n🎉 All JSON files are valid!');
  }

  return results;
}

if (require.main === module) {
  const results = main();
  // 如果有错误，输出到 log 文件
  if (results && results.some(r => !r.valid)) {
    const errorLines = results
      .filter(r => !r.valid)
      .map(r => `❌ ${r.file}\n   Error: ${r.error}`);
    require('fs').writeFileSync('jsoncheck.log', errorLines.join('\n'), 'utf8');
    process.exit(1); // 记得 exit 以便 CI 捕获失败
  }
}

module.exports = { checkJsonFile, findJsonFiles };
