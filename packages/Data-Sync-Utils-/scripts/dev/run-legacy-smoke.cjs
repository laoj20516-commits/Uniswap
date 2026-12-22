const { spawnSync } = require('child_process');
const fs = require('fs');

const scripts = [
  'scripts/legacy/deploy-syncenginev2.ts',
  'scripts/legacy/deploy-datanode-impl.ts',
  'scripts/legacy/deploy-multiple-nodes.ts',
  'scripts/legacy/configure-batch-size.ts',
  'scripts/legacy/upgrade-with-factory.ts',
  'scripts/legacy/upgradeToV2.ts',
  'scripts/legacy/verifyNodes.ts',
  'scripts/legacy/viem-upgrade-factory.ts',
  'scripts/legacy/node-deployer.ts',
  'scripts/legacy/upgrade-specific-node.ts',
  'scripts/legacy/upgrade-all-nodes.ts',
  'scripts/legacy/deploy-multi-chain.ts',
];

const results = [];
for (const script of scripts) {
  console.log(`\n===== ${script} =====`);
  const result = spawnSync(
    'yarn',
    ['hardhat', 'run', script, '--network', 'hardhat'],
    {
      cwd: process.cwd(),
      env: { ...process.env, ALLOW_LEGACY_SCRIPTS: '1' },
      encoding: 'utf8',
      shell: true,
      timeout: 120000,
    }
  );
  const exit = result.status == null ? 124 : result.status;
  const tail = `${result.stdout || ''}\n${result.stderr || ''}`.slice(-900);
  console.log(tail);
  console.log(`exit=${exit}`);
  results.push({ script: script.split('/').pop(), exit });
}

fs.mkdirSync('results', { recursive: true });
fs.writeFileSync(
  'results/legacy-scripts-verification.json',
  JSON.stringify(results, null, 2)
);
const fails = results.filter((r) => r.exit !== 0);
console.log('\nSUMMARY', JSON.stringify({ total: results.length, fails: fails.length, failsDetail: fails }, null, 2));
process.exitCode = fails.length > 0 ? 1 : 0;
