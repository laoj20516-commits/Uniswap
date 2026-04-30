/**
 * Unit tests for pure helpers in `craco.config.utils.cjs` (extracted from `craco.config.cjs`).
 */
import { afterEach, describe, expect, it } from '@jest/globals'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CJS helper at app root
const {
  parseEnvDefaultsContent,
  getProductionWebpackPublicPathFromPublicUrl,
  resolveCraOneOfContainer,
} = require('../../craco.config.utils.cjs') as {
  parseEnvDefaultsContent: (content: string) => Record<string, string>
  getProductionWebpackPublicPathFromPublicUrl: (pub: string | undefined | null) => string
  resolveCraOneOfContainer: (webpackConfig: {
    module?: { rules?: unknown[] }
  }) => { oneOf: unknown[] } | null
}

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Node-only CJS; not `readReactAppEnvVar`
const { getNodeMergedEnvValue } = require('../../cracoNodeEnv.cjs') as {
  getNodeMergedEnvValue: (defaults: Record<string, string>, key: string) => string | undefined
}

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
