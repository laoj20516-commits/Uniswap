/**
 * Contract: Cloud Functions Jest aligns with `jest-preset-shared` (see `jest.cloudJestShared.cjs`).
 * Jest may load `ui/src/assets` via package mocks; production Pages Functions must not
 * import `chainInfo` (PNG asset graph). Use `nativeAddress` / `exploreUrlParamToGraphqlChain`.
 */
import { DEFAULT_NATIVE_PLACEHOLDER_ADDRESS } from 'constants/tokens'
import { DEFAULT_NATIVE_ADDRESS } from 'uniswap/src/features/chains/nativeAddress'
import { ETH_LOGO } from 'ui/src/assets'

describe('cloud Jest preset-shared parity', () => {
  it('should expose DEFAULT_NATIVE_ADDRESS from the Worker-safe leaf module', () => {
    expect(DEFAULT_NATIVE_ADDRESS).toBe(DEFAULT_NATIVE_PLACEHOLDER_ADDRESS)
  })

  it('should resolve ui/src/assets via jest-package-mocks (not raw PNG bytes)', () => {
    expect(ETH_LOGO).toBe('mock-asset-ETH_LOGO.png')
    expect(typeof ETH_LOGO).toBe('string')
  })
})
