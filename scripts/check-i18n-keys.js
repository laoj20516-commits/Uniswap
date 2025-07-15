#!/usr/bin/env node

const fs = require('fs');
const path = require('path');

// 读取 JSON 文件
function loadJsonFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(content);
  } catch (error) {
    console.log(`❌ Failed to load ${filePath}: ${error.message}`);
    return null;
  }
}

// 递归获取所有 key
function getAllKeys(obj, prefix = '', keys = []) {
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'object' && value !== null) {
      getAllKeys(value, fullKey, keys);
    } else {
      keys.push(fullKey);
    }
  }
  return keys;
}

// 检查 key 一致性
function checkKeyConsistency() {
  const translationDir = path.join(__dirname, '../packages/uniswap/src/i18n/locales/translations');
  const files = fs.readdirSync(translationDir).filter(f => f.endsWith('.json'));

  console.log('🔍 Checking i18n key consistency...\n');

  // 加载所有翻译文件
  const translations = {};
  for (const file of files) {
    const lang = file.replace('.json', '');
    const filePath = path.join(translationDir, file);
    const data = loadJsonFile(filePath);
    if (data) {
      translations[lang] = data;
    }
  }

  // 以英文为基准
  const baseLang = 'en';
  if (!translations[baseLang]) {
    console.log('❌ Base language (en.json) not found!');
    process.exit(1);
  }

  const baseKeys = getAllKeys(translations[baseLang]);
  console.log(`📊 Base language (${baseLang}) has ${baseKeys.length} keys\n`);

  let hasIssues = false;
  const issues = [];

  // 检查每个语言的 key
  for (const [lang, data] of Object.entries(translations)) {
    if (lang === baseLang) continue;

    const langKeys = getAllKeys(data);
    const missingKeys = baseKeys.filter(key => !langKeys.includes(key));
    const extraKeys = langKeys.filter(key => !baseKeys.includes(key));

    if (missingKeys.length > 0 || extraKeys.length > 0) {
      hasIssues = true;
      issues.push({ lang, missingKeys, extraKeys });

      console.log(`❌ ${lang}.json:`);
      if (missingKeys.length > 0) {
        console.log(`   Missing keys (${missingKeys.length}):`);
        missingKeys.slice(0, 10).forEach(key => console.log(`     - ${key}`));
        if (missingKeys.length > 10) {
          console.log(`     ... and ${missingKeys.length - 10} more`);
        }
      }
      if (extraKeys.length > 0) {
        console.log(`   Extra keys (${extraKeys.length}):`);
        extraKeys.slice(0, 10).forEach(key => console.log(`     + ${key}`));
        if (extraKeys.length > 10) {
          console.log(`     ... and ${extraKeys.length - 10} more`);
        }
      }
      console.log('');
    } else {
      console.log(`✅ ${lang}.json: All keys match`);
    }
  }

  // 生成详细报告
  if (hasIssues) {
    const report = {
      timestamp: new Date().toISOString(),
      baseLanguage: baseLang,
      totalKeys: baseKeys.length,
      issues: issues.map(issue => ({
        language: issue.lang,
        missingCount: issue.missingKeys.length,
        extraCount: issue.extraKeys.length,
        missingKeys: issue.missingKeys,
        extraKeys: issue.extraKeys
      }))
    };

    fs.writeFileSync('i18n-key-report.json', JSON.stringify(report, null, 2));
    console.log('📄 Detailed report saved to: i18n-key-report.json');
    console.log('\n🚨 Key consistency issues found! Please fix them.');
    process.exit(1);
  } else {
    console.log('\n🎉 All translation files have consistent keys!');
  }
}

if (require.main === module) {
  checkKeyConsistency();
}

module.exports = { checkKeyConsistency };