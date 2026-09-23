/* eslint-env node, jest */

const {
  DEFAULT_TRANSFORM_ALLOWLIST,
  buildTransformIgnorePatterns,
} = require('./transformIgnoreAllowlist.cjs')

describe('transformIgnoreAllowlist helper', () => {
  it('should produce a single-element pattern array shaped like Jest expects', () => {
    const patterns = buildTransformIgnorePatterns()
    expect(Array.isArray(patterns)).toBe(true)
    expect(patterns).toHaveLength(1)
    expect(typeof patterns[0]).toBe('string')
    expect(patterns[0].startsWith('node_modules/(?!(')).toBe(true)
    expect(patterns[0].endsWith(')/)')).toBe(true)
  })

  it('should let core RN packages through the allow-list regex (not be ignored)', () => {
    const [pattern] = buildTransformIgnorePatterns()
    const rx = new RegExp(pattern)
    // `transformIgnorePatterns` matches files that should NOT be transformed.
    // A path containing `node_modules/react-native/...` must NOT match the negative-lookahead pattern.
    expect(rx.test('node_modules/react-native/Libraries/Animated/Animated.js')).toBe(false)
    expect(rx.test('node_modules/@walletconnect/utils/dist/esm/index.js')).toBe(false)
  })

  it('should ignore unrelated `node_modules` (those without an allow-list entry)', () => {
    const [pattern] = buildTransformIgnorePatterns()
    const rx = new RegExp(pattern)
    // Lodash is not on the allow-list — its path should match (i.e. stay ignored / not transformed).
    expect(rx.test('node_modules/lodash/index.js')).toBe(true)
  })

  it('should let opt-in extras through (workspace-local extension contract)', () => {
    const [pattern] = buildTransformIgnorePatterns(['some-test-only-esm'])
    const rx = new RegExp(pattern)
    expect(rx.test('node_modules/some-test-only-esm/dist/index.js')).toBe(false)
  })

  it('should accept arbitrary ad-hoc extensions without forking the preset', () => {
    const [pattern] = buildTransformIgnorePatterns(['some-test-only-esm'])
    const rx = new RegExp(pattern)
    expect(rx.test('node_modules/some-test-only-esm/dist/index.js')).toBe(false)
    // Defaults still apply alongside extras.
    expect(rx.test('node_modules/react-native/Libraries/Animated/Animated.js')).toBe(false)
  })

  it('should keep DEFAULT immutable across calls (callers cannot leak extras into the default)', () => {
    const extras = ['mutator-pkg']
    const before = [...DEFAULT_TRANSFORM_ALLOWLIST]
    buildTransformIgnorePatterns(extras)
    expect([...DEFAULT_TRANSFORM_ALLOWLIST]).toEqual(before)
  })

  it('should expose a frozen default allow-list to prevent accidental mutation by callers', () => {
    expect(Object.isFrozen(DEFAULT_TRANSFORM_ALLOWLIST)).toBe(true)
  })
})
