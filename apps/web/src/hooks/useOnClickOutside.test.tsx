import { fireEvent, render, screen } from '@testing-library/react'
import { useOnClickOutside } from 'hooks/useOnClickOutside'
import { type RefObject, useRef } from 'react'

function OutsideClickHarness({
  onOutside,
  ignoredRef,
}: {
  onOutside: () => void
  ignoredRef?: RefObject<HTMLButtonElement | undefined>
}) {
  const ref = useRef<HTMLDivElement>(null)
  useOnClickOutside(ref, onOutside, ignoredRef ? [ignoredRef] : [])

  return (
    <div>
      <div ref={ref} data-testid="inside">
        panel
      </div>
      <button type="button" data-testid="outside">
        outside
      </button>
    </div>
  )
}

describe('useOnClickOutside', () => {
  it('should invoke handler when mousedown target is outside the node', () => {
    const handler = jest.fn()
    render(<OutsideClickHarness onOutside={handler} />)

    const inside = screen.getByTestId('inside')
    const rectSpy = jest.spyOn(inside, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 40,
      bottom: 40,
      width: 40,
      height: 40,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    fireEvent.mouseDown(document.body, { clientX: 200, clientY: 200, bubbles: true })

    expect(handler).toHaveBeenCalledTimes(1)
    rectSpy.mockRestore()
  })

  it('should not invoke handler when mousedown is inside the node', () => {
    const handler = jest.fn()
    render(<OutsideClickHarness onOutside={handler} />)

    fireEvent.mouseDown(screen.getByTestId('inside'))

    expect(handler).not.toHaveBeenCalled()
  })

  it('should not invoke handler when handler is undefined', () => {
    function Harness() {
      const ref = useRef<HTMLDivElement>(null)
      useOnClickOutside(ref, undefined)
      return (
        <div ref={ref} data-testid="inside">
          x
        </div>
      )
    }
    render(<Harness />)
    expect(() => fireEvent.mouseDown(document.body)).not.toThrow()
  })

  it('should not invoke handler when mousedown is inside an ignored ref', () => {
    const handler = jest.fn()

    function HarnessWithIgnore() {
      const ignoredRef = useRef<HTMLButtonElement>(null)
      return (
        <>
          <OutsideClickHarness onOutside={handler} ignoredRef={ignoredRef} />
          <button type="button" ref={ignoredRef} data-testid="ignored">
            ignored
          </button>
        </>
      )
    }

    render(<HarnessWithIgnore />)

    fireEvent.mouseDown(screen.getByTestId('ignored'))

    expect(handler).not.toHaveBeenCalled()
  })

  it('should invoke handler when rect is zero-sized (portal / JSDOM) so bogus hit-tests do not block close', () => {
    const handler = jest.fn()
    render(<OutsideClickHarness onOutside={handler} />)

    const inside = screen.getByTestId('inside')
    const rectSpy = jest.spyOn(inside, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 0,
      bottom: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    fireEvent.mouseDown(document.body, { clientX: 0, clientY: 0, bubbles: true })

    expect(handler).toHaveBeenCalledTimes(1)
    rectSpy.mockRestore()
  })

  it('should treat click inside bounding rect as inside when target is not a descendant', () => {
    const handler = jest.fn()

    function Harness() {
      const ref = useRef<HTMLDivElement>(null)
      useOnClickOutside(ref, handler)
      return <div ref={ref} data-testid="inside" />
    }

    render(<Harness />)

    const el = screen.getByTestId('inside')
    jest.spyOn(el, 'getBoundingClientRect').mockReturnValue({
      left: 0,
      top: 0,
      right: 100,
      bottom: 100,
      width: 100,
      height: 100,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    })

    fireEvent.mouseDown(document.body, {
      clientX: 50,
      clientY: 50,
      bubbles: true,
    })

    expect(handler).not.toHaveBeenCalled()
  })
})
