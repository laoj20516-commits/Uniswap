/**
 * Contract test for `@shopify/react-native-skia` under Jest (CJS + babel-jest).
 *
 * Manual mock shape is defined once in `packages/ui/skia-jest-manual-mock.cjs` and enforced via
 * `assertSkiaManualMockContract` when the mock is active (default CI).
 *
 * Opt-out `JEST_MOCK_REACT_NATIVE_SKIA=false`: no manual mock; real package is transpiled. Native
 * code may throw; we require that the failure is *not* an untransformed-ESM parse error. If `require`
 * succeeds, we only assert `Canvas` exists (minimal sanity check for the real bundle).
 *
 * Do not use dynamic `import()` here — Jest runs tests as CJS. For ESM-heavy suites use
 * `yarn test:jest-esm` in `packages/uniswap`.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
const {
  assertSkiaManualMockContract,
} = require('ui/skia-jest-manual-mock.cjs') as {
  assertSkiaManualMockContract: (mod: Record<string, unknown>) => void
}

const skiaManualMockExpected =
  process.env.JEST_MOCK_REACT_NATIVE_SKIA !== 'false'

type SkiaModule = Record<string, unknown>

function isUntransformedEsmFailure(message: string): boolean {
  return (
    message.includes('Cannot use import statement outside a module') ||
    message.includes('Unexpected import statement') ||
    /Unexpected token ['"]import['"]/.test(message)
  )
}

function requireSkiaModule(): { ok: true; mod: SkiaModule } | { ok: false; message: string } {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports, @typescript-eslint/no-var-requires
    const mod = require('@shopify/react-native-skia') as SkiaModule
    return { ok: true, mod }
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e)
    return { ok: false, message }
  }
}

describe('@shopify/react-native-skia under Jest', () => {
  it('manual mock matches skia-jest-manual-mock.cjs contract, or real bundle loads / fails only for non-ESM reasons', () => {
    const result = requireSkiaModule()

    if (result.ok) {
      if (skiaManualMockExpected) {
        expect(() => assertSkiaManualMockContract(result.mod)).not.toThrow()
      } else {
        expect(result.mod.Canvas).toBeDefined()
      }
      return
    }

    expect(isUntransformedEsmFailure(result.message)).toBe(false)
  })
})
