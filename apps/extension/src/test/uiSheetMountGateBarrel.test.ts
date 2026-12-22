import { useWebSheetMountGate } from 'ui/src'

/**
 * WEB-6258: extension app code should import from the `ui` package barrel (`ui/src`).
 * `packages/ui` source must keep the deep path for this hook (ESLint `no-restricted-imports` on in-package barrel use).
 */
describe('useWebSheetMountGate (ui barrel, extension)', () => {
  it('should resolve from ui/src', () => {
    expect(typeof useWebSheetMountGate).toBe('function')
  })
})
