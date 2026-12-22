import {
  installAriaHiddenFocusGuard,
  resetAriaHiddenFocusGuardForTests,
} from 'ui/src/components/modal/installAriaHiddenFocusGuard'

describe('installAriaHiddenFocusGuard', () => {
  afterEach(() => {
    resetAriaHiddenFocusGuardForTests()
  })

  it('should blur focus trapped under aria-hidden after install', () => {
    jest.useFakeTimers({ advanceTimers: true })

    installAriaHiddenFocusGuard()

    const trap = document.createElement('div')
    trap.setAttribute('aria-hidden', 'true')
    const input = document.createElement('input')
    trap.appendChild(input)
    document.body.appendChild(trap)
    input.focus()

    trap.setAttribute('aria-hidden', 'true')

    jest.runOnlyPendingTimers()

    expect(document.activeElement).not.toBe(input)

    trap.remove()
    jest.useRealTimers()
  })

  it('should be idempotent when installed twice', () => {
    const first = installAriaHiddenFocusGuard()
    const second = installAriaHiddenFocusGuard()
    expect(second).toBe(first)
  })
})
