/**
 * @jest-environment jsdom
 */
import {
  initializeScrollWatcher,
  resetScrollLockForTests,
  updateScrollLock,
} from 'uniswap/src/components/modals/ScrollLock.web'

function domRect(left: number, top: number, right: number, bottom: number): DOMRect {
  const width = right - left
  const height = bottom - top
  return {
    x: left,
    y: top,
    left,
    top,
    right,
    bottom,
    width,
    height,
    toJSON: () => ({ x: left, y: top, width, height }),
  } as DOMRect
}

/** Matches the off-screen probe `outer` in ScrollLock.web (visibility + overflow-y + one child). */
function isProbeScrollOuter(el: HTMLElement): boolean {
  return (
    el.style.visibility === 'hidden' && el.style.overflowY === 'scroll' && el.children.length === 1
  )
}

function isProbeScrollInner(el: HTMLElement): boolean {
  const p = el.parentElement
  return p != null && isProbeScrollOuter(p)
}

function findNumericStyleGetter(
  prop: 'offsetWidth' | 'clientWidth',
): ((this: HTMLElement) => number) | undefined {
  let proto: object | null = HTMLElement.prototype
  while (proto) {
    const d = Object.getOwnPropertyDescriptor(proto, prop)
    if (d?.get) {
      return d.get as (this: HTMLElement) => number
    }
    proto = Object.getPrototypeOf(proto)
  }
  return undefined
}

describe('ScrollLock.web', () => {
  let mockScrollY = 0

  beforeAll(() => {
    window.scrollTo = jest.fn() as unknown as typeof window.scrollTo
    initializeScrollWatcher()
  })

  beforeEach(() => {
    resetScrollLockForTests()
    document.body.style.cssText = ''
    document.documentElement.removeAttribute('dir')
    mockScrollY = 0
    Object.defineProperty(window, 'scrollY', {
      configurable: true,
      get: (): number => mockScrollY,
    })
  })

  afterEach(() => {
    resetScrollLockForTests()
    document.body.style.cssText = ''
    document.documentElement.removeAttribute('dir')
    Reflect.deleteProperty(window, 'scrollY')
    Reflect.deleteProperty(window, 'innerWidth')
    Reflect.deleteProperty(document.documentElement, 'clientWidth')
  })

  it('should apply scrollbar width on padding-inline-end in LTR and restore', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1100 })
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1085,
    })
    document.documentElement.setAttribute('dir', 'ltr')
    document.body.style.setProperty('padding-inline-end', '4px')

    mockScrollY = 120

    updateScrollLock({ isModalOpen: true })

    expect(document.body.style.position).toBe('fixed')
    expect(document.body.style.top).toBe('-120px')
    expect(document.body.style.getPropertyValue('padding-inline-end').replace(/\s/g, '')).toBe(
      '19px',
    )

    updateScrollLock({ isModalOpen: false })

    expect(document.body.style.position).toBe('')
    expect(document.body.style.top).toBe('')
    expect(document.body.style.getPropertyValue('padding-inline-end').replace(/\s/g, '')).toBe(
      '4px',
    )
  })

  it('should stack nested modal locks and only unlock after the final release (LTR)', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1000 })
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 985,
    })

    mockScrollY = 50

    updateScrollLock({ isModalOpen: true })
    updateScrollLock({ isModalOpen: true })

    expect(document.body.style.position).toBe('fixed')
    expect(document.body.style.getPropertyValue('padding-inline-end').replace(/\s/g, '')).toBe(
      '15px',
    )

    updateScrollLock({ isModalOpen: false })
    expect(document.body.style.position).toBe('fixed')
    expect(document.body.style.getPropertyValue('padding-inline-end').replace(/\s/g, '')).toBe(
      '15px',
    )

    updateScrollLock({ isModalOpen: false })
    expect(document.body.style.position).toBe('')
    expect(document.body.style.getPropertyValue('padding-inline-end')).toBe('')
  })

  it('should probe left gutter in LTR and compensate with padding-inline-start (mock getBoundingClientRect)', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1100 })
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1085,
    })
    document.documentElement.setAttribute('dir', 'ltr')
    document.body.style.setProperty('padding-inline-start', '2px')

    mockScrollY = 0

    const origGbc = HTMLElement.prototype.getBoundingClientRect
    const gbcSpy = jest
      .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
      .mockImplementation(function (this: HTMLElement) {
        if (isProbeScrollOuter(this)) {
          return domRect(0, 0, 128, 96)
        }
        if (isProbeScrollInner(this)) {
          // Larger gap on the physical left → probe returns `'left'` → LTR uses `padding-inline-start`.
          return domRect(24, 0, 128, 220)
        }
        return origGbc.call(this)
      })

    const getOffsetWidth = findNumericStyleGetter('offsetWidth')
    const getClientWidth = findNumericStyleGetter('clientWidth')
    if (!getOffsetWidth || !getClientWidth) {
      gbcSpy.mockRestore()
      throw new Error(
        'Expected offsetWidth/clientWidth getters on HTMLElement prototype chain (jsdom)',
      )
    }

    const owSpy = jest
      .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (isProbeScrollOuter(this)) {
          return 100
        }
        return getOffsetWidth.call(this)
      })
    const cwSpy = jest
      .spyOn(HTMLElement.prototype, 'clientWidth', 'get')
      .mockImplementation(function (this: HTMLElement) {
        if (isProbeScrollOuter(this)) {
          return 82
        }
        return getClientWidth.call(this)
      })

    try {
      updateScrollLock({ isModalOpen: true })

      expect(document.body.style.getPropertyValue('padding-inline-start').replace(/\s/g, '')).toBe(
        '17px',
      )
      expect(document.body.style.getPropertyValue('padding-inline-end')).toBe('')

      updateScrollLock({ isModalOpen: false })

      expect(document.body.style.getPropertyValue('padding-inline-start').replace(/\s/g, '')).toBe(
        '2px',
      )
    } finally {
      gbcSpy.mockRestore()
      owSpy.mockRestore()
      cwSpy.mockRestore()
    }
  })

  it('should apply scrollbar width on padding-inline-start in RTL and restore', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1100 })
    Object.defineProperty(document.documentElement, 'clientWidth', {
      configurable: true,
      value: 1085,
    })
    document.documentElement.setAttribute('dir', 'rtl')
    document.body.style.setProperty('padding-inline-start', '6px')

    mockScrollY = 40

    updateScrollLock({ isModalOpen: true })

    expect(document.body.style.getPropertyValue('padding-inline-start').replace(/\s/g, '')).toBe(
      '21px',
    )

    updateScrollLock({ isModalOpen: false })

    expect(document.body.style.getPropertyValue('padding-inline-start').replace(/\s/g, '')).toBe(
      '6px',
    )
  })

  it('should tolerate extra release calls when depth is already zero', () => {
    updateScrollLock({ isModalOpen: false })
    updateScrollLock({ isModalOpen: false })
    expect(document.body.style.position).toBe('')
  })
})
