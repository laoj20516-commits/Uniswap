/**
 * 在 packages/uniswap 根目录下执行 modifyTradingApiTypes.mts，
 * 确保相对路径 ./src/data/tradingApi/__generated__/models 解析正确
 *（Turbo 有时从仓库根目录执行，导致 cwd 不是包根）
 */
const path = require('path');
const { spawnSync } = require('child_process');

const packageRoot = path.join(__dirname, '..');
const scriptPath = path.join(packageRoot, 'src/data/tradingApi/modifyTradingApiTypes.mts');

const result = spawnSync(
  'node',
  [
    '--no-warnings=ExperimentalWarning',
    '--loader', 'ts-node/esm',
    scriptPath,
  ],
  {
    cwd: packageRoot,
    stdio: 'inherit',
    shell: true,
  }
);

process.exit(result.status ?? 1);
