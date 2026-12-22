/* eslint-env node */
/**
 * @jest-environment node
 * Platform branches use `resolveJestCacheDirectory(..., runtime)` — do not use
 * `jest.replaceProperty(process, 'platform', …)` (fails on Windows when restoring read-only `platform`).
 */
const path = require('path')
const os = require('os')

const {
  DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR,
  resolveJestCacheDirectory,
} = require('./jest-cache-directory.cjs')

describe('resolveJestCacheDirectory', () => {
  const fallback = '/repo/packages/foo/node_modules/.cache/jest'
  const subdir = 'foo-package-jest-cache'

  it('should throw TypeError when fallbackCacheDirectory is missing', () => {
    expect(() =>
      resolveJestCacheDirectory({
        windowsTempSubdir: subdir,
      }),
    ).toThrow(/fallbackCacheDirectory must be a non-empty string/)
  })

  it('should throw TypeError when fallbackCacheDirectory is empty after trim', () => {
    expect(() =>
      resolveJestCacheDirectory({
        fallbackCacheDirectory: '   ',
        windowsTempSubdir: subdir,
      }),
    ).toThrow(/fallbackCacheDirectory must be a non-empty string/)
  })

  it('should throw TypeError when windowsTempSubdir is empty', () => {
    expect(() =>
      resolveJestCacheDirectory({
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: '',
      }),
    ).toThrow(/windowsTempSubdir must resolve to a single safe directory name/)
  })

  it('should throw TypeError when windowsTempSubdir resolves to ..', () => {
    expect(() =>
      resolveJestCacheDirectory({
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: '..',
      }),
    ).toThrow(/windowsTempSubdir must resolve to a single safe directory name/)
  })

  it('should use basename when windowsTempSubdir contains path segments (win32 runtime)', () => {
    const result = resolveJestCacheDirectory(
      {
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: path.join('ignored', 'nested', subdir),
      },
      { platform: 'win32', tmpdir: () => '/mock-tmp' },
    )

    expect(result).toBe(path.join('/mock-tmp', subdir))
  })

  it('should return path.resolve of env value when getEnv returns non-empty (any platform)', () => {
    const result = resolveJestCacheDirectory(
      {
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: subdir,
      },
      {
        platform: 'linux',
        getEnv: (k) => (k === DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR ? path.join('custom', 'jest-cache') : undefined),
      },
    )

    expect(result).toBe(path.resolve(path.join('custom', 'jest-cache')))
  })

  it('should ignore empty env from getEnv and use fallback on linux runtime', () => {
    const result = resolveJestCacheDirectory(
      {
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: subdir,
      },
      {
        platform: 'linux',
        getEnv: () => '  \t  ',
      },
    )

    expect(result).toBe(fallback)
  })

  it('should return fallback on linux runtime when env override is unset', () => {
    const result = resolveJestCacheDirectory(
      {
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: subdir,
      },
      { platform: 'linux', getEnv: () => undefined },
    )

    expect(result).toBe(fallback)
  })

  it('should return tmpdir + basename on win32 runtime when env override is unset', () => {
    const result = resolveJestCacheDirectory(
      {
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: subdir,
      },
      { platform: 'win32', tmpdir: () => '/mock-tmp', getEnv: () => undefined },
    )

    expect(result).toBe(path.join('/mock-tmp', subdir))
  })

  it('should read custom envVar via getEnv', () => {
    const result = resolveJestCacheDirectory(
      {
        fallbackCacheDirectory: fallback,
        windowsTempSubdir: subdir,
        envVar: 'JEST_CACHE_DIRECTORY_TEST_CUSTOM',
      },
      {
        platform: 'linux',
        getEnv: (k) => (k === 'JEST_CACHE_DIRECTORY_TEST_CUSTOM' ? '/override-by-custom-env' : undefined),
      },
    )

    expect(result).toBe(path.resolve('/override-by-custom-env'))
  })

  it('should export DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR', () => {
    expect(DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR).toBe('JEST_CACHE_DIRECTORY')
  })

  it('should use process.env JEST_CACHE_DIRECTORY when runtime.getEnv is omitted', () => {
    const prev = process.env.JEST_CACHE_DIRECTORY
    process.env.JEST_CACHE_DIRECTORY = path.join('env-driven', 'jest-cache')
    try {
      const result = resolveJestCacheDirectory(
        {
          fallbackCacheDirectory: fallback,
          windowsTempSubdir: subdir,
        },
        { platform: 'linux' },
      )
      expect(result).toBe(path.resolve(path.join('env-driven', 'jest-cache')))
    } finally {
      if (prev === undefined) {
        delete process.env.JEST_CACHE_DIRECTORY
      } else {
        process.env.JEST_CACHE_DIRECTORY = prev
      }
    }
  })
})

describe('package / app jest cache wrappers', () => {
  it('should expose expected subdir constants', () => {
    expect(require('./web-jest-cache-directory.cjs').WEB_JEST_CACHE_SUBDIR).toBe('uniswap-interface-jest-cache')
    expect(require('./uniswap-jest-cache-directory.cjs').UNISWAP_PACKAGE_JEST_CACHE_SUBDIR).toBe(
      'uniswap-package-jest-cache',
    )
    expect(require('./ui-jest-cache-directory.cjs').UI_PACKAGE_JEST_CACHE_SUBDIR).toBe('ui-package-jest-cache')
    expect(require('./wallet-jest-cache-directory.cjs').WALLET_PACKAGE_JEST_CACHE_SUBDIR).toBe(
      'wallet-package-jest-cache',
    )
    expect(require('./utilities-jest-cache-directory.cjs').UTILITIES_PACKAGE_JEST_CACHE_SUBDIR).toBe(
      'utilities-package-jest-cache',
    )
    expect(require('./extension-jest-cache-directory.cjs').EXTENSION_APP_JEST_CACHE_SUBDIR).toBe(
      'extension-app-jest-cache',
    )
    expect(require('./mobile-jest-cache-directory.cjs').MOBILE_APP_JEST_CACHE_SUBDIR).toBe('mobile-app-jest-cache')
    expect(require('./backend-jest-cache-directory.cjs').BACKEND_JEST_CACHE_SUBDIR).toBe('backend-jest-cache')
  })

  it('should resolve each wrapper to fallback on non-win32', () => {
    if (process.platform === 'win32') {
      return
    }
    const fb = '/pkg/node_modules/.cache/jest'
    expect(require('./web-jest-cache-directory.cjs').resolveWebJestCacheDirectory(fb)).toBe(fb)
    expect(require('./uniswap-jest-cache-directory.cjs').resolveUniswapPackageJestCacheDirectory(fb)).toBe(fb)
    expect(require('./ui-jest-cache-directory.cjs').resolveUiPackageJestCacheDirectory(fb)).toBe(fb)
    expect(require('./wallet-jest-cache-directory.cjs').resolveWalletPackageJestCacheDirectory(fb)).toBe(fb)
    expect(require('./utilities-jest-cache-directory.cjs').resolveUtilitiesPackageJestCacheDirectory(fb)).toBe(fb)
    expect(require('./extension-jest-cache-directory.cjs').resolveExtensionAppJestCacheDirectory(fb)).toBe(fb)
    expect(require('./mobile-jest-cache-directory.cjs').resolveMobileAppJestCacheDirectory(fb)).toBe(fb)
    const backendRoot = '/repo/backend'
    expect(require('./backend-jest-cache-directory.cjs').resolveBackendJestCacheDirectory(backendRoot)).toBe(
      path.join(backendRoot, '.jest-cache'),
    )
  })

  it('should resolve each wrapper under os.tmpdir on win32', () => {
    if (process.platform !== 'win32') {
      return
    }
    const fb = 'D:\\pkg\\node_modules\\.cache\\jest'
    const tmp = os.tmpdir()
    expect(require('./web-jest-cache-directory.cjs').resolveWebJestCacheDirectory(fb)).toBe(
      path.join(tmp, 'uniswap-interface-jest-cache'),
    )
    expect(require('./uniswap-jest-cache-directory.cjs').resolveUniswapPackageJestCacheDirectory(fb)).toBe(
      path.join(tmp, 'uniswap-package-jest-cache'),
    )
    expect(require('./ui-jest-cache-directory.cjs').resolveUiPackageJestCacheDirectory(fb)).toBe(
      path.join(tmp, 'ui-package-jest-cache'),
    )
    expect(require('./wallet-jest-cache-directory.cjs').resolveWalletPackageJestCacheDirectory(fb)).toBe(
      path.join(tmp, 'wallet-package-jest-cache'),
    )
    expect(require('./utilities-jest-cache-directory.cjs').resolveUtilitiesPackageJestCacheDirectory(fb)).toBe(
      path.join(tmp, 'utilities-package-jest-cache'),
    )
    expect(require('./extension-jest-cache-directory.cjs').resolveExtensionAppJestCacheDirectory(fb)).toBe(
      path.join(tmp, 'extension-app-jest-cache'),
    )
    expect(require('./mobile-jest-cache-directory.cjs').resolveMobileAppJestCacheDirectory(fb)).toBe(
      path.join(tmp, 'mobile-app-jest-cache'),
    )
    expect(require('./backend-jest-cache-directory.cjs').resolveBackendJestCacheDirectory('D:\\repo\\backend')).toBe(
      path.join(tmp, 'backend-jest-cache'),
    )
  })
})
