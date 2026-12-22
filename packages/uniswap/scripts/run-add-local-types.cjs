/**
 * 在 packages/uniswap 根目录下执行 Trading API 类型修补，
 * 确保相对路径 ./src/data/tradingApi/__generated__/models 解析正确
 *（Turbo 有时从仓库根目录执行，导致 cwd 不是包根）
 *
 * 使用 ts-node + require：Node 22 上 .mts 经 tsx 拉起的 .ts 子模块易出现 ESM/CJS 命名导出不兼容。
 */
const path = require('path');

const packageRoot = path.join(__dirname, '..');

require('ts-node').register({
  transpileOnly: true,
  compilerOptions: {
    module: 'CommonJS',
    moduleResolution: 'Node10',
    esModuleInterop: true,
  },
});

const logicPath = path.join(packageRoot, 'src/data/tradingApi/modifyTradingApiTypes.logic.ts');

try {
  const { runModifyTradingApiTypes } = require(logicPath);
  runModifyTradingApiTypes(packageRoot);
} catch (err) {
  console.error(err);
  process.exit(1);
}
