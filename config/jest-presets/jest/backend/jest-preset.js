/**
 * Shared Jest preset for backend Node tests.
 * Used by backend/jest.config.js so backend reuses root config.
 * Backend 本体为 `type:module`（生产 ESM），但测试经 ts-jest + `useESM: false` 以 CommonJS 执行；勿在此 preset 里加 `extensionsToTreatAsEsm`（与 backend jest 策略冲突）。
 * TS 路径与 `config/tsconfig/workspace-packages.json`；Jest 变换用 `backend/tsconfig.jest.json`（CommonJS）。最小 Node-only 参考见 `../jest-node-config.cjs`（仅 *.test.cjs）。
 *
 * Workspace 包映射：`path.join(MONOREPO_ROOT, 'packages', …)`（由本 preset 路径上溯四级得仓库根）。Jest 的 `<rootDir>` 仅为 backend 包目录（roots/testMatch），与 apps/web 的 homepage/publicPath 无关。
 */
const path = require('path')
const { transformIgnorePatterns } = require('./node-modules-esm-transform-allowlist.cjs')
const { withJestGlobals } = require('../with-jest-globals.cjs')

/** 本文件位于 `config/jest-presets/jest/backend/jest-preset.js` → 向上四级为 monorepo 根 */
const MONOREPO_ROOT = path.resolve(__dirname, '../../../..')
function workspacePkg(...segments) {
  return path.join(MONOREPO_ROOT, 'packages', ...segments)
}

module.exports = withJestGlobals({
  /**
   * 不使用 ts-jest default-esm / Node --experimental-vm-modules：测试以 CommonJS 执行，
   * 顶层 `jest.mock` 可先于被测模块加载（与 backend jest.config 中 `useESM: false` 一致）。
   */
  testEnvironment: 'node',
  injectGlobals: true,
  testTimeout: 10000,
  clearMocks: true,
  resetMocks: true,
  restoreMocks: true,
  collectCoverageFrom: [
    'src/**/*.{ts,tsx}',
    '!src/**/*.d.ts',
    '!src/**/*.test.ts',
    '!src/**/*.integration.test.ts',
    '!src/**/__tests__/**',
    '!**/node_modules/**',
  ],
  setupFilesAfterEnv: [],
  moduleNameMapper: {
    /**
     * 根 `package.json` 将 `@uniswap/sdk-core` 别名到 `@laotl5342/sdk-core`（同一 workspace 包）。
     * Jest 须让两 specifier 落在同一 `index.ts`，且测试中禁止对 `@laotl5342/sdk-core` 做浅层 jest.mock
     *（仅导出 ChainId 等）—— 否则会污染 `jest.requireActual('@uniswap/smart-order-router')` 内
     * `import { Token } from '@uniswap/sdk-core'` 的模块图，出现 `Token is not a constructor`。
     */
    '^@uniswap/sdk-core$': workspacePkg('sdk-core', 'src', 'index.ts'),
    '^@laotl5342/sdk-core$': workspacePkg('sdk-core', 'src', 'index.ts'),
    '^@uniswap/router-sdk$': workspacePkg('router-sdk', 'src', 'index.ts'),
    '^@laotl5342/router-sdk$': workspacePkg('router-sdk', 'src', 'index.ts'),
    '^@uniswap/v2-sdk$': workspacePkg('v2-sdk', 'src', 'index.ts'),
    '^@laotl5342/v2-sdk$': workspacePkg('v2-sdk', 'src', 'index.ts'),
    '^@uniswap/v3-sdk$': workspacePkg('v3-sdk', 'src', 'index.ts'),
    '^@laotl5342/v3-sdk$': workspacePkg('v3-sdk', 'src', 'index.ts'),
    '^@uniswap/v4-sdk$': workspacePkg('v4-sdk', 'src', 'index.ts'),
    '^@laotl5342/v4-sdk$': workspacePkg('v4-sdk', 'src', 'index.ts'),
    // workspace 包 @laotl5342/universal-router：无 index.ts；package exports / TS paths 的「.」入口均为 constants.ts
    '^@laotl5342/universal-router$': workspacePkg('universal-router', 'src', 'constants.ts'),
    // 子路径：Jest 不解析 package exports，显式映射到源码
    '^@laotl5342/universal-router/planner$': workspacePkg('universal-router', 'src', 'planner.ts'),
    '^@laotl5342/universal-router/constants$': workspacePkg('universal-router', 'src', 'constants.ts'),
    '^@laotl5342/universal-router/commandParser$': workspacePkg('universal-router', 'src', 'commandParser.ts'),
    '^@laotl5342/universal-router/contractEncoding$': workspacePkg('universal-router', 'src', 'contractEncoding.ts'),
    '^@laotl5342/swap-router-contracts/contractEncoding$': workspacePkg('swap-router-contracts', 'src', 'contractEncoding.ts'),
    '^@laotl5342/swap-router-contracts/(.*)$': workspacePkg('swap-router-contracts', '$1'),
    '^@laotl5342/across-contracts/contractEncoding$': workspacePkg('across-contracts', 'src', 'contractEncoding.ts'),
    '^@laotl5342/across-contracts/spokePoolAddresses$': workspacePkg('across-contracts', 'src', 'spokePoolAddresses.ts'),
    '^@laotl5342/across-contracts/(.*)$': workspacePkg('across-contracts', '$1'),
    '^utilities/src/(.*)\\.js$': workspacePkg('utilities', 'src', '$1.ts'),
    '^utilities/src/(.*)$': workspacePkg('utilities', 'src', '$1'),
    '^@uniswap/trading-api-route-types$': workspacePkg('trading-api-route-types', 'src', 'index.ts'),
    '^@laotl5342/ethers-lib-utils$': workspacePkg('ethers-lib-utils', 'src', 'index.ts'),
    // 勿加宽泛的 `(\\.\\./)+constants/abis\\.js`：会劫持 workspace 包内相对路径，须解析到各包自己的 abis。
    // lodash-es/* → lodash/*（Jest CJS，如 token-list-bridge-utils）；裸 `lodash-es` 若出现再补 shim
    '^lodash-es/(.*)$': 'lodash/$1',
    '^(\\.{1,2}/.*)\\.js$': '$1',
  },
  // 白名单逻辑见同目录 node-modules-esm-transform-allowlist.cjs（.cjs 便于 ESM jest.config require）
  transformIgnorePatterns,
})
