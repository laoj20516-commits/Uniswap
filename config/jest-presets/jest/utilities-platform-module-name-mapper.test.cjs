/**
 * Unit test for utilities platform Jest mappers (web / native).
 * Keeps wallet/web Jest wired to real platform files instead of PlatformSplit stubs.
 */
'use strict'

const path = require('path')
const {
  getUtilitiesNativeModuleNameMapper,
  getUtilitiesWebModuleNameMapper,
} = require('./utilities-platform-module-name-mapper.cjs')

/** `config/jest-presets/jest` → monorepo `packages/` */
const packagesDir = path.join(__dirname, '../../../packages')

describe('utilities-platform-module-name-mapper', () => {
  it('should map environment/env to env.native.ts for native Jest', () => {
    const mapper = getUtilitiesNativeModuleNameMapper({ packagesDir })
    expect(mapper['^utilities/src/environment/env$']).toBe(
      path.join(packagesDir, 'utilities', 'src', 'environment', 'env.native.ts'),
    )
  })

  it('should map environment/env to env.web.ts for web Jest', () => {
    const mapper = getUtilitiesWebModuleNameMapper({ packagesDir })
    expect(mapper['^utilities/src/environment/env$']).toBe(
      path.join(packagesDir, 'utilities', 'src', 'environment', 'env.web.ts'),
    )
  })

  it('should map platform barrel to index.native.ts for native Jest', () => {
    const mapper = getUtilitiesNativeModuleNameMapper({ packagesDir })
    expect(mapper['^utilities/src/platform$']).toBe(
      path.join(packagesDir, 'utilities', 'src', 'platform', 'index.native.ts'),
    )
  })
})
