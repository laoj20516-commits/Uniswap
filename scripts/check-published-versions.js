const { execSync } = require('child_process');

const packages = [
  '@laotl5342/lib',
  '@laotl5342/sdk-core',
  '@laotl5342/v3-sdk',
  '@laotl5342/uniswapx-sdk',
  '@laotl5342/universal-router-sdk',
  '@laotl5342/router-sdk',
  '@laotl5342/v2-sdk',
  '@laotl5342/ethers-rs-mobile',
  '@laotl5342/merkle-distributor',
  '@laotl5342/permit2-sdk',
  '@laotl5342/token-lists',
  '@laotl5342/token-list-bridge-utils',
  '@laotl5342/v2-core',
  '@laotl5342/v3-core',
  '@laotl5342/v3-periphery',
  '@laotl5342/v3-staker',
  '@laotl5342/swap-router-contracts'
];

console.log('📦 @laotl5342 包发布版本信息:\n');

const results = {};

packages.forEach(pkg => {
  try {
    const output = execSync(`npm view ${pkg} versions --json`, { encoding: 'utf8' });
    const versions = JSON.parse(output);
    results[pkg] = Array.isArray(versions) ? versions : [versions];
    console.log(`✅ ${pkg}: ${Array.isArray(versions) ? versions.join(', ') : versions}`);
  } catch (error) {
    results[pkg] = null;
    console.log(`❌ ${pkg}: 未发布`);
  }
});

console.log('\n📊 统计信息:');
const published = Object.values(results).filter(v => v !== null).length;
const total = packages.length;
console.log(`已发布: ${published}/${total} 个包`);

console.log('\n📋 详细版本信息:');
console.log(JSON.stringify(results, null, 2));
