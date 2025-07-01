const fs = require('fs');
const path = require('path');

// 只处理已发布的包
const publishedPackages = [
  'lib',
  'sdk-core',
  'v3-sdk',
  'uniswapx-sdk',
  'universal-router-sdk',
  'v2-sdk',
  'merkle-distributor',
  'permit2-sdk',
  'token-lists',
  'token-list-bridge-utils',
  'v2-core',
  'v3-core',
  'v3-periphery',
  'v3-staker',
  'swap-router-contracts',
];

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

console.log('🔧 只修正已发布 @laotl5342 包的 @uniswap 导入为 @laotl5342 ...');

publishedPackages.forEach(pkg => {
  const srcDir = path.join(packagesDir, pkg, 'src');
  if (fs.existsSync(srcDir)) {
    console.log(`处理包: ${pkg}`);
    processDirectory(srcDir);
  }
});

console.log('✅ 全部修正完成！');