/**
 * Unit tests for pure helpers in `craco.config.utils.cjs` (extracted from `craco.config.cjs`).
 */
import { afterEach, describe, expect, it } from '@jest/globals'

/* eslint-disable @typescript-eslint/no-require-imports -- CJS helpers at app root */
const {
  parseEnvDefaultsContent,
  getProductionWebpackPublicPathFromPublicUrl,
  resolveCraOneOfContainer,
  prependAppSrcToWebpackResolveModules,
  shouldExcludeUniswapSrcFromRnBabel,
} = require('../../craco.config.utils.cjs') as {
  parseEnvDefaultsContent: (content: string) => Record<string, string>
  getProductionWebpackPublicPathFromPublicUrl: (pub: string | undefined | null) => string
  resolveCraOneOfContainer: (webpackConfig: {
    module?: { rules?: unknown[] }
  }) => { oneOf: unknown[] } | null
  prependAppSrcToWebpackResolveModules: (
    webpackConfig: {
      resolve?: {
        modules?: string[]
        byDependency?: Record<string, { modules?: string[] } & Record<string, unknown>>
      }
    },
    appRoot: string,
  ) => string[]
  shouldExcludeUniswapSrcFromRnBabel: (absPath: string) => boolean
}

/**
 * CRA DefinePlugin.definitions shape used by `patchWebpackDefinePluginProcessEnv`
 * (`cracoNodeEnv.cjs`): nested `process.env`, optional flat `process.env.*` keys to delete,
 * and `__RUNTIME_REACT_APP_ENV__` object-literal source for dynamic `readReactAppEnvVar`.
 */
type CracoDefinePluginDefinitions = {
  'process.env'?: Record<string, string>
  __RUNTIME_REACT_APP_ENV__?: string
} & Record<string, string | Record<string, string> | undefined>

type CracoDefinePlugin = {
  constructor?: { name?: string }
  definitions?: CracoDefinePluginDefinitions
}

const {
  getNodeMergedEnvValue,
  buildReactAppEnvProcessEnvPatch,
  buildRuntimeReactAppEnvDefineValue,
  patchWebpackDefinePluginProcessEnv,
  applyReactAppEnvDefinePluginContract,
  resolveReactAppGitCommitHash,
  syncReactAppGitCommitHashToProcessEnv,
  webpackConfigHasRuntimeReactAppEnvDefine,
  isNodeDevelopmentEnv,
  isNodeProductionEnv,
  isStorybookWebpackBuild,
  EXPO_OS_WEB_DEFINE_PLUGIN_VALUE,
  readNodeProcessEnv,
} = require('../../cracoNodeEnv.cjs') as {
  getNodeMergedEnvValue: (defaults: Record<string, string>, key: string) => string | undefined
  buildReactAppEnvProcessEnvPatch: (
    defaults: Record<string, string>,
    getEnvValue: (key: string) => string | undefined,
    commitHash: string,
  ) => Record<string, string>
  buildRuntimeReactAppEnvDefineValue: (patch: Record<string, string>) => string
  patchWebpackDefinePluginProcessEnv: (
    webpackConfig: { plugins?: CracoDefinePlugin[] },
    patch: Record<string, string>,
  ) => void
  applyReactAppEnvDefinePluginContract: (
    webpackConfig: { plugins?: CracoDefinePlugin[] },
    opts: {
      envDefaults: Record<string, string>
      getEnvValue: (key: string) => string | undefined
      commitHash: string
    },
  ) => Record<string, string>
  resolveReactAppGitCommitHash: (getEnvValue: (key: string) => string | undefined) => string
  syncReactAppGitCommitHashToProcessEnv: (commitHash: string) => void
  webpackConfigHasRuntimeReactAppEnvDefine: (webpackConfig: {
    plugins?: CracoDefinePlugin[]
  }) => boolean
  isNodeDevelopmentEnv: () => boolean
  isNodeProductionEnv: () => boolean
  isStorybookWebpackBuild: () => boolean
  EXPO_OS_WEB_DEFINE_PLUGIN_VALUE: string
  readNodeProcessEnv: (key: string) => string | undefined
}
/* eslint-enable @typescript-eslint/no-require-imports */

describe('node process env guards (cracoNodeEnv.cjs)', () => {
  const env = process.env as Record<string, string | undefined>
  const originalNodeEnv = env.NODE_ENV
  const originalStorybook = env.STORYBOOK

  afterEach(() => {
    env.NODE_ENV = originalNodeEnv
    env.STORYBOOK = originalStorybook
  })

  it('should classify NODE_ENV for webpack/craco', () => {
    env.NODE_ENV = 'development'
    expect(isNodeDevelopmentEnv()).toBe(true)
    expect(isNodeProductionEnv()).toBe(false)
    env.NODE_ENV = 'production'
    expect(isNodeDevelopmentEnv()).toBe(false)
    expect(isNodeProductionEnv()).toBe(true)
  })

  it('should detect Storybook webpack builds', () => {
    env.STORYBOOK = '1'
    expect(isStorybookWebpackBuild()).toBe(true)
    delete env.STORYBOOK
    expect(isStorybookWebpackBuild()).toBe(false)
  })

  it('should expose EXPO_OS web DefinePlugin literal', () => {
    expect(EXPO_OS_WEB_DEFINE_PLUGIN_VALUE).toBe('"web"')
  })

  it('should read non-empty process env keys', () => {
    env.REACT_APP_CRACO_READ_NODE_ENV_TEST = 'static'
    expect(readNodeProcessEnv('REACT_APP_CRACO_READ_NODE_ENV_TEST')).toBe('static')
    env.REACT_APP_CRACO_READ_NODE_ENV_TEST = ''
    expect(readNodeProcessEnv('REACT_APP_CRACO_READ_NODE_ENV_TEST')).toBeUndefined()
    delete env.REACT_APP_CRACO_READ_NODE_ENV_TEST
  })
})

describe('getNodeMergedEnvValue (cracoNodeEnv.cjs)', () => {
  const env = process.env as Record<string, string | undefined>
  const key = 'REACT_APP_CRACO_NODE_ENV_TEST_MERGE'

  afterEach(() => {
    delete env[key]
  })

  it('should prefer process.env when key is declared including empty string', () => {
    const defaults = { [key]: 'from-defaults' }
    env[key] = ''
    expect(getNodeMergedEnvValue(defaults, key)).toBe('')
  })

  it('should use defaults when key is not declared on process.env', () => {
    const defaults = { [key]: 'from-defaults' }
    delete env[key]
    expect(getNodeMergedEnvValue(defaults, key)).toBe('from-defaults')
  })

  it('should return undefined when absent in both', () => {
    delete env[key]
    expect(getNodeMergedEnvValue({}, key)).toBeUndefined()
  })
})

describe('buildReactAppEnvProcessEnvPatch / patchWebpackDefinePluginProcessEnv', () => {
  it('should merge REACT_APP_* into CRA nested process.env DefinePlugin', () => {
    const defaults: Record<string, string> = { REACT_APP_STATSIG_API_KEY: 'from-local-file' }
    const patch = buildReactAppEnvProcessEnvPatch(defaults, (k) => defaults[k], 'abc123')
    expect(patch.REACT_APP_STATSIG_API_KEY).toBe(JSON.stringify('from-local-file'))
    expect(patch.REACT_APP_GIT_COMMIT_HASH).toBe(JSON.stringify('abc123'))

    const craPlugin: CracoDefinePlugin = {
      constructor: { name: 'DefinePlugin' },
      definitions: {
        'process.env': {
          NODE_ENV: '"development"',
          REACT_APP_STATSIG_API_KEY: '""',
        },
        'process.env.REACT_APP_STATSIG_API_KEY': '"stale-flat"',
      },
    }
    const webpackConfig = { plugins: [craPlugin] }
    patchWebpackDefinePluginProcessEnv(webpackConfig, patch)

    const { definitions } = craPlugin
    if (!definitions?.['process.env']) {
      throw new Error('expected nested process.env DefinePlugin definitions after patch')
    }
    expect(definitions['process.env'].REACT_APP_STATSIG_API_KEY).toBe(JSON.stringify('from-local-file'))
    expect(definitions['process.env.REACT_APP_STATSIG_API_KEY']).toBeUndefined()

    const runtimeReactAppEnv = definitions.__RUNTIME_REACT_APP_ENV__
    if (typeof runtimeReactAppEnv !== 'string') {
      throw new Error('expected __RUNTIME_REACT_APP_ENV__ DefinePlugin object-literal source after patch')
    }
    expect(runtimeReactAppEnv).toContain('REACT_APP_STATSIG_API_KEY')
    expect(runtimeReactAppEnv).toContain('from-local-file')
  })

  it('should build __RUNTIME_REACT_APP_ENV__ object-literal source from patch', () => {
    const src = buildRuntimeReactAppEnvDefineValue({
      REACT_APP_UNISWAP_GATEWAY_DNS: JSON.stringify('http://127.0.0.1:4000/api'),
    })
    expect(JSON.parse(src)).toEqual({
      REACT_APP_UNISWAP_GATEWAY_DNS: 'http://127.0.0.1:4000/api',
    })
  })

  it('should add DefinePlugin with runtime env when webpack config has none (Storybook / non-CRA)', () => {
    const defaults: Record<string, string> = {
      REACT_APP_UNISWAP_GATEWAY_DNS: 'http://127.0.0.1:4000/api',
    }
    const webpackConfig: { plugins: CracoDefinePlugin[] } = { plugins: [] }
    const patch = applyReactAppEnvDefinePluginContract(webpackConfig, {
      envDefaults: defaults,
      getEnvValue: (k) => defaults[k],
      commitHash: 'storybook-hash',
    })
    expect(webpackConfigHasRuntimeReactAppEnvDefine(webpackConfig)).toBe(true)
    expect(patch.REACT_APP_UNISWAP_GATEWAY_DNS).toBe(JSON.stringify('http://127.0.0.1:4000/api'))

    const definePlugin = webpackConfig.plugins.find((p) => p.constructor?.name === 'DefinePlugin')
    if (!definePlugin?.definitions) {
      throw new Error('expected DefinePlugin after applyReactAppEnvDefinePluginContract')
    }
    const runtime = definePlugin.definitions.__RUNTIME_REACT_APP_ENV__
    if (typeof runtime !== 'string') {
      throw new Error('expected __RUNTIME_REACT_APP_ENV__ string define')
    }
    expect(JSON.parse(runtime).REACT_APP_UNISWAP_GATEWAY_DNS).toBe('http://127.0.0.1:4000/api')
    expect(JSON.parse(runtime).REACT_APP_GIT_COMMIT_HASH).toBe('storybook-hash')
    // Access-layer contract: only REACT_APP_* (and commit hash), not NODE_ENV/STORYBOOK/PUBLIC_URL.
    expect(JSON.parse(runtime).STORYBOOK).toBeUndefined()
    expect(JSON.parse(runtime).NODE_ENV).toBeUndefined()
  })

  it('should resolve commit hash from getEnvValue when already set', () => {
    expect(
      resolveReactAppGitCommitHash((k) =>
        k === 'REACT_APP_GIT_COMMIT_HASH' ? 'abcdeadbeef' : undefined,
      ),
    ).toBe('abcdeadbeef')
  })

  it('should sync commit hash onto process.env inside applyReactAppEnvDefinePluginContract', () => {
    const env = process.env as Record<string, string | undefined>
    const previous = env.REACT_APP_GIT_COMMIT_HASH
    try {
      const defaults: Record<string, string> = { REACT_APP_FOO: 'bar' }
      const webpackConfig: { plugins: CracoDefinePlugin[] } = { plugins: [] }
      applyReactAppEnvDefinePluginContract(webpackConfig, {
        envDefaults: defaults,
        getEnvValue: (k) => defaults[k],
        commitHash: 'contract-hash-1',
      })
      expect(env.REACT_APP_GIT_COMMIT_HASH).toBe('contract-hash-1')
    } finally {
      if (previous === undefined) {
        delete env.REACT_APP_GIT_COMMIT_HASH
      } else {
        syncReactAppGitCommitHashToProcessEnv(previous)
      }
    }
  })
})

describe('parseEnvDefaultsContent', () => {
  it('should parse KEY=value lines and strip surrounding quotes', () => {
    const out = parseEnvDefaultsContent(`
# comment
FOO=bar
EMPTY=
QUOTED="double"
SINGLE='single'

`)
    expect(out.FOO).toBe('bar')
    expect(out.EMPTY).toBe('')
    expect(out.QUOTED).toBe('double')
    expect(out.SINGLE).toBe('single')
  })

  it('should preserve = inside values', () => {
    const out = parseEnvDefaultsContent('URL=https://x.com/a=b')
    expect(out.URL).toBe('https://x.com/a=b')
  })
})

describe('getProductionWebpackPublicPathFromPublicUrl', () => {
  it('should return / when PUBLIC_URL is empty, undefined, or whitespace', () => {
    expect(getProductionWebpackPublicPathFromPublicUrl(undefined)).toBe('/')
    expect(getProductionWebpackPublicPathFromPublicUrl(null)).toBe('/')
    expect(getProductionWebpackPublicPathFromPublicUrl('')).toBe('/')
    expect(getProductionWebpackPublicPathFromPublicUrl('   ')).toBe('/')
  })

  it('should normalize absolute http(s) URLs with trailing slash', () => {
    expect(getProductionWebpackPublicPathFromPublicUrl('https://cdn.example.com/app')).toBe(
      'https://cdn.example.com/app/',
    )
    expect(getProductionWebpackPublicPathFromPublicUrl('https://cdn.example.com/app/')).toBe(
      'https://cdn.example.com/app/',
    )
  })

  it('should use ./ for . or empty path segment after trim', () => {
    expect(getProductionWebpackPublicPathFromPublicUrl('.')).toBe('./')
  })

  it('should prefix relative subpath with slash', () => {
    expect(getProductionWebpackPublicPathFromPublicUrl('/my-app')).toBe('/my-app/')
  })
})

describe('resolveCraOneOfContainer', () => {
  it('should return null when rules are missing', () => {
    expect(resolveCraOneOfContainer({})).toBeNull()
    expect(resolveCraOneOfContainer({ module: {} })).toBeNull()
  })

  it('should return rules[1] when it has oneOf', () => {
    const oneOf = [{ test: /\.tsx$/ }]
    const cfg = { module: { rules: [null, { oneOf }] } }
    expect(resolveCraOneOfContainer(cfg)).toEqual({ oneOf })
  })

  it('should find first rule with oneOf when rules[1] has no oneOf', () => {
    const oneOf = [1]
    const cfg = {
      module: {
        rules: [{ notOneOf: true }, { oneOf }],
      },
    }
    expect(resolveCraOneOfContainer(cfg)).toEqual({ oneOf })
  })

  it('should find nested rules[].oneOf', () => {
    const oneOf = [2]
    const cfg = {
      module: {
        rules: [
          {
            rules: [{ oneOf }],
          },
        ],
      },
    }
    expect(resolveCraOneOfContainer(cfg)).toEqual({ oneOf })
  })
})

describe('prependAppSrcToWebpackResolveModules', () => {
  it('should set src ahead of app and bare node_modules (no webpack ellipsis)', () => {
    const cfg = { resolve: { modules: ['node_modules'] } }
    const out = prependAppSrcToWebpackResolveModules(cfg, '/repo/apps/web')
    expect(out[0]).toMatch(/[/\\]src$/)
    expect(out[1]).toMatch(/[/\\]node_modules$/)
    expect(out[2]).toBe('node_modules')
    expect(out).not.toContain('...')
  })

  it('should copy modules onto byDependency.esm used by import in .tsx', () => {
    const cfg: {
      resolve: {
        modules: string[]
        byDependency: {
          esm: { fullySpecified: boolean; modules?: string[] }
          commonjs: { modules?: string[] }
        }
      }
    } = {
      resolve: {
        modules: ['node_modules'],
        byDependency: { esm: { fullySpecified: true }, commonjs: {} },
      },
    }
    prependAppSrcToWebpackResolveModules(cfg, '/repo/apps/web')
    expect(cfg.resolve.byDependency.esm.modules?.[0]).toMatch(/[/\\]src$/)
    expect(cfg.resolve.byDependency.esm.modules?.[2]).toBe('node_modules')
    expect(cfg.resolve.byDependency.commonjs.modules?.[0]).toMatch(/[/\\]src$/)
    expect(cfg.resolve.byDependency.esm.fullySpecified).toBe(true)
  })

  it('should create byDependency.esm modules when byDependency was missing', () => {
    const cfg: { resolve: { modules?: string[]; byDependency?: { esm?: { modules?: string[] } } } } = {
      resolve: {},
    }
    prependAppSrcToWebpackResolveModules(cfg, '/repo/apps/web')
    expect(cfg.resolve.byDependency?.esm?.modules?.[0]).toMatch(/[/\\]src$/)
  })
})

describe('shouldExcludeUniswapSrcFromRnBabel', () => {
  it('should exclude data/links on Windows backslash paths (graphql-ws ESM)', () => {
    expect(
      shouldExcludeUniswapSrcFromRnBabel(
        'D:\\my-uniswap-interface-main\\packages\\uniswap\\src\\data\\links.ts',
      ),
    ).toBe(true)
    expect(
      shouldExcludeUniswapSrcFromRnBabel(
        'D:/my-uniswap-interface-main/packages/uniswap/src/data/links.ts',
      ),
    ).toBe(true)
  })

  it('should not exclude unrelated uniswap modules', () => {
    expect(
      shouldExcludeUniswapSrcFromRnBabel(
        'D:\\my-uniswap-interface-main\\packages\\uniswap\\src\\features\\transactions\\swap\\hooks.ts',
      ),
    ).toBe(false)
  })
})
