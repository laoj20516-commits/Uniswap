/* eslint-env node */
/**
 * Cloud Functions Jest — shared options aligned with `config/jest-presets/jest/jest-preset-shared.js`.
 * Node `test:cloud:utils` / `test:cloud` use this instead of pulling RN `setup.js` (jest-expo graph).
 *
 * Production `shared-cloud` must not import `chainInfo`; tests may, via mappers + babel-jest below.
 */
const path = require('path')
const { buildTransformIgnorePatterns } = require('../../../config/jest-presets/jest/transformIgnoreAllowlist.cjs')

const TS_JEST_OPTIONS = {
  // Exclusive Workers Fetch typings — do not merge lib.dom / react-native BodyInit_.
  // https://developers.cloudflare.com/workers/languages/typescript/
  tsconfig: path.join(__dirname, 'tsconfig.jest.json'),
  diagnostics: {
    // Dual-platform utilities (window / Cypress) are typechecked under Workers-only libs here.
    // 2345/2322/2339: Node undici Fetch vs `@cloudflare/workers-types` (Response.body / webSocket).
    ignoreCodes: [7016, 2304, 2345, 2322, 2339],
  },
}

/**
 * @param {string} functionsDir Absolute path to `apps/web/functions`
 */
function createCloudFunctionsModuleNameMapper(functionsDir) {
  const webSrc = path.join(functionsDir, '../src')
  const monorepoRoot = path.resolve(functionsDir, '../../..')
  const utilitiesRoot = path.join(monorepoRoot, 'packages/utilities')
  return {
    '^shared-cloud/(.*)$': path.join(webSrc, 'shared-cloud/$1'),
    '^constants/(.*)$': path.join(webSrc, 'constants/$1'),
    '^hooks/useConnect$': path.join(webSrc, 'hooks/useConnect.tsx'),
    '^@/hooks/useConnect$': path.join(webSrc, 'hooks/useConnect.tsx'),
    '^hooks/connectionProvider$': path.join(webSrc, 'hooks/connectionProvider.tsx'),
    '^@/hooks/connectionProvider$': path.join(webSrc, 'hooks/connectionProvider.tsx'),
    '^hooks/wagmiConnectWrappers$': path.join(webSrc, 'hooks/wagmiConnectWrappers.tsx'),
    '^@/hooks/wagmiConnectWrappers$': path.join(webSrc, 'hooks/wagmiConnectWrappers.tsx'),
    '^utils/(.*)$': path.join(functionsDir, 'utils/$1'),
    '^uniswap/(.*)$': path.join(monorepoRoot, 'packages/uniswap/$1'),
    // `.js` ESM specifiers → `.ts` sources (must precede the general utilities mapper).
    [`^utilities/(.+)\\.js$`]: `${utilitiesRoot}/$1.ts`,
    '^utilities/(.*)$': `${utilitiesRoot}/$1`,
    '^ui/(.*)$': path.join(monorepoRoot, 'packages/ui/$1'),
    '^ui/src/(.*)$': path.join(monorepoRoot, 'packages/ui/src/$1'),
    '^cypress/fixtures/(.*)$': path.join(functionsDir, '../cypress/fixtures/$1'),
    '^playwright/(fixtures|mocks|anvil|utils|selectors)/(.*)$': path.join(webSrc, 'playwright/$1/$2'),
    '^react-native-dotenv$': path.join(functionsDir, 'test-utils/reactNativeDotenv.stub.cjs'),
    '^react-native$': path.join(functionsDir, 'test-utils/react-native.workers-stub.cjs'),
    '^react-native/(.*)$': path.join(functionsDir, 'test-utils/react-native.workers-stub.cjs'),
    '^(.+[\\\\/]packages[\\\\/][^\\\\/]+[\\\\/]src[\\\\/].+)\\.js$': '$1.ts',
    // jest-preset-shared: binary/static assets → stub (Jest cannot execute PNG as JS).
    '.+\\.(css|style|less|sass|scss|png|jpe?g|gif|webp|ttf|woff|woff2|mp4)$': 'jest-transform-stub',
    '\\.svg$': 'jest-transformer-svg',
  }
}

function createCloudFunctionsTransform() {
  return {
    '\\.svg$': 'jest-transformer-svg',
    '^.+\\.(jsx?|mjs)$': 'babel-jest',
    '^.+\\.(ts|tsx)$': ['ts-jest', TS_JEST_OPTIONS],
  }
}

/**
 * @param {string} functionsDir
 */
function createCloudFunctionsRoots(functionsDir) {
  const monorepoRoot = path.resolve(functionsDir, '../../..')
  const sharedCloudDir = path.join(functionsDir, '../src/shared-cloud')
  return [
    functionsDir,
    sharedCloudDir,
    path.join(monorepoRoot, 'packages/uniswap'),
    path.join(monorepoRoot, 'packages/utilities'),
    path.join(monorepoRoot, 'packages/ui'),
  ]
}

function createCloudFunctionsTransformIgnorePatterns() {
  return buildTransformIgnorePatterns()
}

/** `ui/jest-package-mocks.cjs` — same `ui/src/assets` handling as `packages/uniswap` Jest. */
function resolveCloudUiJestPackageMocks() {
  return path.resolve(__dirname, '../../../packages/ui/jest-package-mocks.cjs')
}

function resolveCloudPreSetupFile() {
  return path.join(__dirname, 'jest.cloudPreSetup.cjs')
}

function resolveSharedCloudTestDir(functionsDir) {
  return path.join(functionsDir, '../src/shared-cloud')
}

module.exports = {
  createCloudFunctionsModuleNameMapper,
  createCloudFunctionsTransform,
  createCloudFunctionsTransformIgnorePatterns,
  createCloudFunctionsRoots,
  resolveCloudUiJestPackageMocks,
  resolveCloudPreSetupFile,
  resolveSharedCloudTestDir,
}
