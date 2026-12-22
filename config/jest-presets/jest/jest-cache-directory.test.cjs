/* eslint-env node */
/**
 * @jest-environment node
 * Platform branches use `resolveJestCacheDirectory(..., runtime)` — do not use
 * `jest.replaceProperty(process, 'platform', …)` (fails on Windows when restoring read-only `platform`).
 */
const path = require('path')

const {
  DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR,
  DURABLE_JEST_CACHE_DIRNAME,
  resolvePackageRootDir,
  resolveJestCacheDirectory,
} = require('./jest-cache-directory.cjs')

describe('resolvePackageRootDir', () => {
  it('should strip node_modules/.cache suffix to package root', () => {
    const candidate = path.join('D:', 'pkg', 'node_modules', '.cache', 'jest')
    expect(resolvePackageRootDir(candidate)).toBe(path.join('D:', 'pkg'))
  })

  it('should return dirname when candidate is bare .jest-cache', () => {
    const candidate = path.join('D:', 'repo', 'backend', DURABLE_JEST_CACHE_DIRNAME)
    expect(resolvePackageRootDir(candidate)).toBe(path.join('D:', 'repo', 'backend'))
  })

  it('should treat plain package root as-is', () => {
    const candidate = path.join('D:', 'pkg')
    expect(resolvePackageRootDir(candidate)).toBe(path.resolve(candidate))
  })
})

describe('resolveJestCacheDirectory', () => {
  const packageRoot = path.join('D:', 'pkg')
  const subdir = 'foo-package-jest-cache'

  it('should throw TypeError when packageRootDir is missing', () => {
    expect(() =>
      resolveJestCacheDirectory({
        cacheSubdir: subdir,
      }),
    ).toThrow(/packageRootDir/)
  })

  it('should throw TypeError when packageRootDir is empty after trim', () => {
    expect(() =>
      resolveJestCacheDirectory({
        packageRootDir: '   ',
        cacheSubdir: subdir,
      }),
    ).toThrow(/packageRootDir/)
  })

  it('should throw TypeError when cacheSubdir is empty and not bare', () => {
    expect(() =>
      resolveJestCacheDirectory({
        packageRootDir: packageRoot,
        cacheSubdir: '',
      }),
    ).toThrow(/cacheSubdir must resolve to a single safe directory name/)
  })

  it('should throw TypeError when cacheSubdir resolves to ..', () => {
    expect(() =>
      resolveJestCacheDirectory({
        packageRootDir: packageRoot,
        cacheSubdir: '..',
      }),
    ).toThrow(/cacheSubdir must resolve to a single safe directory name/)
  })

  it('should use basename when cacheSubdir contains path segments', () => {
    const result = resolveJestCacheDirectory(
      {
        packageRootDir: packageRoot,
        cacheSubdir: path.join('ignored', 'nested', subdir),
      },
      { getEnv: () => undefined },
    )

    expect(result).toBe(path.join(packageRoot, DURABLE_JEST_CACHE_DIRNAME, subdir))
  })

  it('should return path.resolve of env value when getEnv returns non-empty', () => {
    const result = resolveJestCacheDirectory(
      {
        packageRootDir: packageRoot,
        cacheSubdir: subdir,
      },
      {
        getEnv: (k) => (k === DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR ? path.join('custom', 'jest-cache') : undefined),
      },
    )

    expect(result).toBe(path.resolve(path.join('custom', 'jest-cache')))
  })

  it('should ignore empty env and use durable .jest-cache/<subdir> on any platform', () => {
    const result = resolveJestCacheDirectory(
      {
        packageRootDir: packageRoot,
        cacheSubdir: subdir,
      },
      {
        platform: 'linux',
        getEnv: () => '  \t  ',
      },
    )

    expect(result).toBe(path.join(packageRoot, DURABLE_JEST_CACHE_DIRNAME, subdir))
  })

  it('should derive package root from legacy node_modules/.cache path', () => {
    const result = resolveJestCacheDirectory(
      {
        packageRootDir: path.join(packageRoot, 'node_modules', '.cache', 'jest'),
        cacheSubdir: subdir,
      },
      { getEnv: () => undefined },
    )

    expect(result).toBe(path.join(packageRoot, DURABLE_JEST_CACHE_DIRNAME, subdir))
  })

  it('should support deprecated fallbackCacheDirectory + windowsTempSubdir aliases', () => {
    const result = resolveJestCacheDirectory(
      {
        fallbackCacheDirectory: path.join(packageRoot, 'node_modules', '.cache', 'jest'),
        windowsTempSubdir: subdir,
      },
      { getEnv: () => undefined },
    )

    expect(result).toBe(path.join(packageRoot, DURABLE_JEST_CACHE_DIRNAME, subdir))
  })

  it('should return bare .jest-cache when bare: true', () => {
    const result = resolveJestCacheDirectory(
      {
        packageRootDir: path.join('D:', 'repo', 'backend'),
        bare: true,
      },
      { getEnv: () => undefined },
    )

    expect(result).toBe(path.join('D:', 'repo', 'backend', DURABLE_JEST_CACHE_DIRNAME))
  })

  it('should export DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR', () => {
    expect(DEFAULT_JEST_CACHE_DIRECTORY_ENV_VAR).toBe('JEST_CACHE_DIRECTORY')
  })

  it('should use process.env JEST_CACHE_DIRECTORY when runtime.getEnv is omitted', () => {
    const prev = process.env.JEST_CACHE_DIRECTORY
    process.env.JEST_CACHE_DIRECTORY = path.join('env-driven', 'jest-cache')
    try {
      const result = resolveJestCacheDirectory({
        packageRootDir: packageRoot,
        cacheSubdir: subdir,
      })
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
  const prevEnv = process.env.JEST_CACHE_DIRECTORY

  beforeEach(() => {
    delete process.env.JEST_CACHE_DIRECTORY
  })

  afterAll(() => {
    if (prevEnv === undefined) {
      delete process.env.JEST_CACHE_DIRECTORY
    } else {
      process.env.JEST_CACHE_DIRECTORY = prevEnv
    }
  })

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

  it('should resolve every wrapper under package .jest-cache with a stable subdir', () => {
    const pkg = path.join('D:', 'pkg')
    expect(require('./web-jest-cache-directory.cjs').resolveWebJestCacheDirectory(pkg)).toBe(
      path.join(pkg, DURABLE_JEST_CACHE_DIRNAME, 'uniswap-interface-jest-cache'),
    )
    expect(require('./uniswap-jest-cache-directory.cjs').resolveUniswapPackageJestCacheDirectory(pkg)).toBe(
      path.join(pkg, DURABLE_JEST_CACHE_DIRNAME, 'uniswap-package-jest-cache'),
    )
    expect(require('./ui-jest-cache-directory.cjs').resolveUiPackageJestCacheDirectory(pkg)).toBe(
      path.join(pkg, DURABLE_JEST_CACHE_DIRNAME, 'ui-package-jest-cache'),
    )
    expect(require('./wallet-jest-cache-directory.cjs').resolveWalletPackageJestCacheDirectory(pkg)).toBe(
      path.join(pkg, DURABLE_JEST_CACHE_DIRNAME, 'wallet-package-jest-cache'),
    )
    expect(require('./utilities-jest-cache-directory.cjs').resolveUtilitiesPackageJestCacheDirectory(pkg)).toBe(
      path.join(pkg, DURABLE_JEST_CACHE_DIRNAME, 'utilities-package-jest-cache'),
    )
    expect(require('./extension-jest-cache-directory.cjs').resolveExtensionAppJestCacheDirectory(pkg)).toBe(
      path.join(pkg, DURABLE_JEST_CACHE_DIRNAME, 'extension-app-jest-cache'),
    )
    expect(require('./mobile-jest-cache-directory.cjs').resolveMobileAppJestCacheDirectory(pkg)).toBe(
      path.join(pkg, DURABLE_JEST_CACHE_DIRNAME, 'mobile-app-jest-cache'),
    )
    expect(require('./backend-jest-cache-directory.cjs').resolveBackendJestCacheDirectory(path.join('D:', 'repo', 'backend'))).toBe(
      path.join('D:', 'repo', 'backend', DURABLE_JEST_CACHE_DIRNAME),
    )
  })
})
