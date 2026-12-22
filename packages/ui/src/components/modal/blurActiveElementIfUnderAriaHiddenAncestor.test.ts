import {
  blurActiveElementIfUnderAriaHiddenAncestor,
  isElementUnderAriaHiddenAncestor,
  scheduleBlurFocusUnderAriaHiddenAncestor,
} from 'ui/src/components/modal/blurActiveElementIfUnderAriaHiddenAncestor'

describe('blurActiveElementIfUnderAriaHiddenAncestor', () => {
  it('should detect aria-hidden ancestors', () => {
    const trap = document.createElement('div')
    trap.setAttribute('aria-hidden', 'true')
    const child = document.createElement('span')
    trap.appendChild(child)
    document.body.appendChild(trap)

    expect(isElementUnderAriaHiddenAncestor(child)).toBe(true)

    trap.remove()
  })

  it('should detect data-aria-hidden ancestors (Radix / Reown)', () => {
    const trap = document.createElement('div')
    trap.setAttribute('data-aria-hidden', 'true')
    const child = document.createElement('span')
    trap.appendChild(child)
    document.body.appendChild(trap)

    expect(isElementUnderAriaHiddenAncestor(child)).toBe(true)

    trap.remove()
  })

  it('should blur focused element under aria-hidden ancestor', () => {
    const trap = document.createElement('div')
    trap.setAttribute('aria-hidden', 'true')
    const input = document.createElement('input')
    trap.appendChild(input)
    document.body.appendChild(trap)
    input.focus()

    blurActiveElementIfUnderAriaHiddenAncestor()

    expect(document.activeElement).not.toBe(input)
    trap.remove()
  })

  it('should blur on scheduled passes including animation frames', () => {
    jest.useFakeTimers({ advanceTimers: true })

    const trap = document.createElement('div')
    trap.setAttribute('aria-hidden', 'true')
    const input = document.createElement('input')
    trap.appendChild(input)
    document.body.appendChild(trap)
    input.focus()

    const cleanup = scheduleBlurFocusUnderAriaHiddenAncestor()

    jest.runOnlyPendingTimers()

    expect(document.activeElement).not.toBe(input)

    cleanup()
    trap.remove()
    jest.useRealTimers()
  })
})
