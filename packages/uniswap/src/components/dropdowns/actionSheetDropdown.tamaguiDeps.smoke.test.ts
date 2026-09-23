/**
 * Smoke: `ActionSheetDropdown` must resolve Portal / AnimatePresence / styled via the same
 * `ui/src/tamagui/*` entry points used in production (not the `tamagui` barrel — webpack can
 * leave those named exports undefined while Jest mocks of `tamagui` still pass).
 */
describe('ActionSheetDropdown tamagui subpath deps (webpack parity)', () => {
  it('exposes Portal from ui/src/tamagui/portal', () => {
    const { Portal } = require('ui/src/tamagui/portal')
    expect(Portal).toBeDefined()
    expect(typeof Portal === 'function' || typeof Portal === 'object').toBe(true)
  })

  it('exposes AnimatePresence from ui/src/tamagui/animatePresence', () => {
    const { AnimatePresence } = require('ui/src/tamagui/animatePresence')
    expect(AnimatePresence).toBeDefined()
    expect(typeof AnimatePresence === 'function' || typeof AnimatePresence === 'object').toBe(true)
  })

  it('exposes styled from ui/src/tamagui/styled', () => {
    const { styled } = require('ui/src/tamagui/styled')
    expect(typeof styled).toBe('function')
  })
})
