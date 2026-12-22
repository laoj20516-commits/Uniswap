/**
 * Smoke: `ActionSheetDropdown` must not rely on `tamagui` barrel for `Portal` / `AnimatePresence`
 * (webpack can leave those exports undefined while Jest tests that mock `tamagui` still pass).
 * These assertions target the same subpath entry points as production code.
 */
describe('ActionSheetDropdown tamagui subpath deps (webpack parity)', () => {
  it('exposes Portal from @tamagui/portal', () => {
    const { Portal } = require('@tamagui/portal')
    expect(Portal).toBeDefined()
    expect(typeof Portal === 'function' || typeof Portal === 'object').toBe(true)
  })

  it('exposes AnimatePresence from @tamagui/animate-presence', () => {
    const { AnimatePresence } = require('@tamagui/animate-presence')
    expect(AnimatePresence).toBeDefined()
    expect(typeof AnimatePresence === 'function' || typeof AnimatePresence === 'object').toBe(true)
  })

  it('exposes styled from @tamagui/web (ui/tamagui/styled re-export path)', () => {
    const { styled } = require('@tamagui/web')
    expect(typeof styled).toBe('function')
  })
})
