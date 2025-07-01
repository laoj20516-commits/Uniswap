const fs = require('fs');
const path = require('path');

const routerSdkPath = path.join(__dirname, '../packages/router-sdk/src');

// 需要替换的映射
const replacements = {
  '@laotl5342/sdk-core': '@laotl5342/sdk-core',
  '@laotl5342/v2-sdk': '@laotl5342/v2-sdk',
  '@laotl5342/v3-sdk': '@laotl5342/v3-sdk',
  '@laotl5342/swap-router-contracts': '@laotl5342/swap-router-contracts'
};

// 递归处理目录
function processDirectory(dirPath) {
  const files = fs.readdirSync(dirPath);

  files.forEach(file => {
    const filePath = path.join(dirPath, file);
    const stat = fs.statSync(filePath);

    if (stat.isDirectory()) {
      processDirectory(filePath);
    } else if (file.endsWith('.ts') || file.endsWith('.js')) {
      processFile(filePath);
    }
  });
}

// 处理单个文件
function processFile(filePath) {
  console.log(`Processing: ${filePath}`);

  let content = fs.readFileSync(filePath, 'utf8');
  let modified = false;

  Object.entries(replacements).forEach(([oldImport, newImport]) => {
    if (content.includes(oldImport)) {
      content = content.replace(new RegExp(oldImport.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), newImport);
      modified = true;
      console.log(`  Replaced: ${oldImport} -> ${newImport}`);
    }
  });

  if (modified) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`  ✅ Updated: ${filePath}`);
  }
}

console.log('🔧 Fixing router-sdk imports...\n');
processDirectory(routerSdkPath);
console.log('\n✅ All imports have been updated!');
