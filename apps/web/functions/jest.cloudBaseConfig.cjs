/* eslint-env node */
/**
 * Shared Jest options for Cloud Functions (`test:cloud` + `test:cloud:utils`).
 * Module mappers / transforms align with `jest.cloudJestShared.cjs` (same as `jest-preset-shared` asset stubs).
 */
const path = require('path')
const { resolveJestCacheDirectory } = require('../../../config/jest-presets/jest/jest-cache-directory.cjs')
const {
  createCloudFunctionsModuleNameMapper,
  createCloudFunctionsTransform,
  createCloudFunctionsTransformIgnorePatterns,
  createCloudFunctionsRoots,
  resolveCloudUiJestPackageMocks,
  resolveCloudPreSetupFile,
} = require('./jest.cloudJestShared.cjs')

const functionsDir = __dirname
const webAppRoot = path.join(functionsDir, '..')

function createCloudJestBaseConfig(overrides = {}) {
  return {
    rootDir: functionsDir,
    roots: createCloudFunctionsRoots(functionsDir),
    setupFiles: [resolveCloudPreSetupFile(), resolveCloudUiJestPackageMocks()],
    setupFilesAfterEnv: [
      '<rootDir>/../../../config/jest-presets/jest/registerWebSnapshotSerializers.cjs',
      '<rootDir>/setupAfterEnv.ts',
    ],
    moduleNameMapper: createCloudFunctionsModuleNameMapper(functionsDir),
    transform: createCloudFunctionsTransform(),
    transformIgnorePatterns: createCloudFunctionsTransformIgnorePatterns(),
    testTimeout: 360_000,
    // Cloud suites import large monorepo graphs; serial runs avoid Windows OOM under parallel workers.
    maxWorkers: 1,
    cacheDirectory: resolveJestCacheDirectory({
      packageRootDir: webAppRoot,
      cacheSubdir: 'cloud-jest',
    }),
    ...overrides,
  }
}

module.exports = {
  createCloudJestBaseConfig,
  functionsDir,
}
