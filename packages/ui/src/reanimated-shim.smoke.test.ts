/**
 * Smoke: `moduleNameMapper` must map `react-native-reanimated` → jest-react-native-reanimated-shim.cjs
 * with named exports tests/app code use (see config/jest-presets/jest/jest-preset.js).
 */
import { makeMutable } from 'react-native-reanimated'

describe('jest-react-native-reanimated shim (preset)', () => {
  it('exposes makeMutable as a named export', () => {
    expect(makeMutable).toBeDefined()
    expect(typeof makeMutable).toBe('function')
  })
})
