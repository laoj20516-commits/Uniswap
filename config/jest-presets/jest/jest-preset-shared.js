// this allows us to use es6, es2017, es2018 syntax (const, spread operators outside of array literals, etc.)
/* eslint-env es6, es2017, es2018 */
/**
 * Shared Jest options for the monorepo **without** `testEnvironment`.
 *
 * - Default consumers use `jest-preset.js`, which spreads this
 *   object and sets `testEnvironment: 'jsdom'` (packages, web-style tests).
 * - **Jest-Expo / React Native app configs** should `require('./jest-preset-shared')` instead: spreading
 *   the default preset injects `testEnvironment: 'jsdom'`, which overrides `jest-expo` / RN’s
 *   `react-native/jest/react-native-env` and breaks native bridge mocks (`__fbBatchedBridgeConfig`, …).
 *
 * Same idea as ESLint layering (`packages/eslint-config`: `native.js` vs `webPlatform.js` / `base.js`).
 *
 * Windows Jest transform-cache EPERM: each app/package sets `cacheDirectory` via `*-jest-cache-directory.cjs`.
 */
const path = require('path')
const { replacePathSepForRegex } = require('jest-regex-util')
const { withJestGlobals } = require('./with-jest-globals.cjs')

/** 与 `jest-config` 中 `NODE_MODULES` + `replacePathSepForRegex` 同源，避免手写 `[/\\\\]`。 */
function pathSegmentRegex(dirName) {
  return replacePathSepForRegex(`${path.sep}${dirName}${path.sep}`)
}

const NODE_MODULES_PATTERN = pathSegmentRegex('node_modules')

/**
 * 说明：Jest 的 `<rootDir>`（见下方 `moduleNameMapper`）表示**当前加载本 preset 的 jest.config 所在包目录**，
 * 与 TypeScript `compilerOptions.rootDir`（各包 tsconfig 的编译根）不是同一概念；勿在 tsconfig 里为对齐 Jest 而批量删改 rootDir。
 */

/** @type any */
module.exports = withJestGlobals({
  preset: 'ts-jest',
  testEnvironmentOptions: {
    customExportConditions: ['react-native'],
  },
  transform: {
    '\\.svg$': 'jest-transformer-svg',
    '^.+\\.jsx?$': 'babel-jest',
  },
  moduleDirectories: ['node_modules', 'src'],
  moduleFileExtensions: ['jest.tsx', 'jest.ts', 'ts', 'tsx', 'js', 'mjs', 'cjs', 'jsx', 'json', 'node', 'mp4'],
  moduleNameMapper: {
    // Shared RN stubs — single implementation under ./mocks/ (do not duplicate under apps/*/ __mocks__).
    '^@shopify/react-native-skia$': require.resolve('./mocks/@shopify/react-native-skia.cjs'),
    '^@react-native-masked-view/masked-view$': require.resolve('./mocks/@react-native-masked-view/masked-view.ts'),
    // Force preset consumers (ui, uniswap, …) to the stub even when Yarn nests reanimated under packages/ui.
    '^react-native-reanimated$': require.resolve('./jest-react-native-reanimated-shim.cjs'),
    '.+\\.(css|style|less|sass|scss|png|jpg|ttf|woff|woff2|mp4)$': 'jest-transform-stub',
    // `import … from 'src/…'`（extension/mobile 等）：必须保留 `<rootDir>/src` — 本 preset 多包共用，rootDir 为**各 jest.config 所在包**（如 apps/extension、packages/uniswap），不能用 preset 的 `__dirname` 或仓库根绝对路径替代。
    '^src/(.*)$': '<rootDir>/src/$1',
    // Workspace uniswapx-sdk / permit2-sdk TS sources may use `.js` specifiers (NodeNext).
    '^(.+[\\\\/]uniswapx-sdk[\\\\/]src[\\\\/].+)\\.js$': '$1.ts',
    '^(.+[\\\\/]permit2-sdk[\\\\/]src[\\\\/].+)\\.js$': '$1.ts',
  },
  modulePathIgnorePatterns: [NODE_MODULES_PATTERN],
  testPathIgnorePatterns: [
    NODE_MODULES_PATTERN,
    pathSegmentRegex('dist'),
    pathSegmentRegex('build'),
    pathSegmentRegex('coverage'),
  ],
  testMatch: [
    '**/__tests__/**/*.[jt]s?(x)',
    '**/?(*.)+(spec|test).[tj]s?(x)',
  ],
  setupFiles: [require.resolve('./jest-react-act-env.cjs')],
  setupFilesAfterEnv: [require.resolve('./setup.js')],
  // Allowlist `@datadog/mobile-react-native` so `babel-jest` can compile it (and its RN imports) when a
  // suite calls `jest.unmock('@datadog/mobile-react-native')` (e.g. `packages/utilities` Datadog.native tests).
  transformIgnorePatterns: [
    'node_modules/(?!(react-native|react-native-web|react-native-modal-selector|react-native-modal-datetime-picker|@storybook/react-native|@react-native-community/datetimepicker|react-native-image-colors|uuid|react-native-reanimated|react-native-safe-area-context|react-native-localize|@react-native-masked-view|@statsig-js/js-client|@statsig/react-native-bindings|@statsig/react-bindings|@statsig/js-local-overrides|@react-native|@react-native-firebase|@uniswap/client-embeddedwallet|@uniswap/client-search|@uniswap/client-explore|react-native-webview|@gorhom|expo.*|d3-(array|color|format|interpolate|path|scale|shape|time-format|time)|internmap|react-native-qrcode-svg|react-native-modal|react-native-animatable|react-native-masked-view|redux-persist|react-native-url-polyfill|react-native-context-menu-view|react-native-wagmi-charts|react-native-markdown-display|react-native-redash|@walletconnect|moti|react-native-image-picker|wagmi|viem|rn-qr-generator|@shopify/react-native-skia|@datadog/mobile-react-native)/)',
  ],
  collectCoverage: false, // only collect in CI
  clearMocks: true,
})
