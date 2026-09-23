import { blurActiveElementBeforeOverlay } from 'ui/src/components/modal/blurActiveElementBeforeOverlay'

describe('blurActiveElementBeforeOverlay', () => {
  it('should blur the active element when it is an HTMLElement', () => {
    const button = document.createElement('button')
    document.body.appendChild(button)
    button.focus()
    expect(document.activeElement).toBe(button)

    blurActiveElementBeforeOverlay()

    expect(document.activeElement).not.toBe(button)
    document.body.removeChild(button)
  })

  it('should no-op when active element is body', () => {
    document.body.focus()
    expect(document.activeElement).toBe(document.body)

    expect(() => blurActiveElementBeforeOverlay()).not.toThrow()
  })
})
