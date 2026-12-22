/**
 * Ensures `ui/src` barrel subpath re-exports resolve to real implementations (not lost to `tamagui` star-export in webpack).
 */
describe('ui tamagui subpath re-exports', () => {
  it('exports useMedia from useMedia entry', () => {
    const { useMedia } = require('./useMedia')
    expect(useMedia).toBeDefined()
    expect(typeof useMedia).toBe('function')
  })

  it('exports styled from styled entry', () => {
    const { styled } = require('./styled')
    expect(typeof styled).toBe('function')
  })

  it('exports Portal and AnimatePresence', () => {
    const { Portal } = require('./portal')
    const { AnimatePresence } = require('./animatePresence')
    expect(Portal).toBeDefined()
    expect(AnimatePresence).toBeDefined()
  })
})
