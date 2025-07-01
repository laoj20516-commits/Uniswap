const fs = require('fs');
const path = require('path');

const packagesDir = path.join(__dirname, '../packages');

const replacements = {
  '@laotl5342/sdk-core': '@laotl5342/sdk-core',
  '@laotl5342/v2-sdk': '@laotl5342/v2-sdk',
  '@laotl5342/v3-sdk': '@laotl5342/v3-sdk',
  '@laotl5342/swap-router-contracts': '@laotl5342/swap-router-contracts',
};

function processDirectory(dirPath) {
  if (!fs.existsSync(dirPath)) return;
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

function processFile(filePath) {
  let content = fs.readFileSync(filePath, 'utf8');
  let modified = false;
  Object.entries(replacements).forEach(([oldImport, newImport]) => {
    if (content.includes(oldImport)) {
      content = content.replace(new RegExp(oldImport.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), newImport);
      modified = true;
      console.log(`  Replaced: ${oldImport} -> ${newImport} in ${filePath}`);
    }
  });
  if (modified) {
    fs.writeFileSync(filePath, content, 'utf8');
  }
}

console.log('🔧 批量修正所有包的 @uniswap 导入为 @laotl5342 ...');

fs.readdirSync(packagesDir).forEach(pkg => {
  const srcDir = path.join(packagesDir, pkg, 'src');
  if (fs.existsSync(srcDir)) {
    console.log(`处理包: ${pkg}`);
    processDirectory(srcDir);
  }
});

console.log('✅ 全部修正完成！');