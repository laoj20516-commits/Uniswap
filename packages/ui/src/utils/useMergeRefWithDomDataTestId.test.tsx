/**
 * @jest-environment jsdom
 *
 * Exercises the real DOM path (`setAttribute` / `removeAttribute` on HTML elements).
 * Run: `yarn workspace ui test --testPathPattern=useMergeRefWithDomDataTestId`
 */
import { act, render, screen } from '@testing-library/react'
import { type Ref, createRef, useState } from 'react'
import type { TamaguiElement } from 'tamagui'
import { useMergeRefWithDomDataTestId } from 'ui/src/utils/useMergeRefWithDomDataTestId'

function DomButtonHost({
  hostTestId,
  forwardedRef,
}: {
  hostTestId?: string
  forwardedRef?: Ref<TamaguiElement>
}): JSX.Element {
  const mergedRef = useMergeRefWithDomDataTestId(forwardedRef, hostTestId)
  return (
    <button type="button" ref={mergedRef as Ref<HTMLButtonElement>}>
      action
    </button>
  )
}

function DomDivHost({ hostTestId }: { hostTestId?: string }): JSX.Element {
  const mergedRef = useMergeRefWithDomDataTestId(undefined, hostTestId)
  return <div ref={mergedRef as Ref<HTMLDivElement>} />
}

function ToggleHost(): JSX.Element {
  const [id, setId] = useState('first-id')
  const mergedRef = useMergeRefWithDomDataTestId(undefined, id)
  return (
    <div>
      <button
        type="button"
        ref={mergedRef as Ref<HTMLButtonElement>}
        onClick={() => setId('second-id')}
      >
        toggle
      </button>
    </div>
  )
}

describe('useMergeRefWithDomDataTestId', () => {
  it('should set data-testid on a real DOM button after mount when hostTestId is provided', () => {
    render(<DomButtonHost hostTestId="navbar-connect-wallet" />)
    const el = screen.getByRole('button', { name: /action/i }) as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('navbar-connect-wallet')
  })

  it('should update data-testid on the same DOM host when hostTestId changes between renders', () => {
    const { rerender } = render(<DomButtonHost hostTestId="pool-details-swap-button" />)
    const el = screen.getByRole('button', { name: /action/i }) as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('pool-details-swap-button')

    rerender(<DomButtonHost hostTestId="pool-details-close-button" />)
    expect(el.getAttribute('data-testid')).toBe('pool-details-close-button')
  })

  it('should remove data-testid when hostTestId becomes undefined', () => {
    const { rerender } = render(<DomButtonHost hostTestId="temp-id" />)
    const el = screen.getByRole('button', { name: /action/i }) as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('temp-id')

    rerender(<DomButtonHost />)
    expect(el.hasAttribute('data-testid')).toBe(false)
  })

  it('should remove data-testid when hostTestId becomes an empty string', () => {
    const { rerender } = render(<DomButtonHost hostTestId="x" />)
    const el = screen.getByRole('button', { name: /action/i }) as HTMLElement
    expect(el.getAttribute('data-testid')).toBe('x')

    rerender(<DomButtonHost hostTestId="" />)
    expect(el.hasAttribute('data-testid')).toBe(false)
  })

  it('should not set data-testid when hostTestId is undefined on initial mount', () => {
    render(<DomButtonHost />)
    const el = screen.getByRole('button', { name: /action/i }) as HTMLElement
    expect(el.hasAttribute('data-testid')).toBe(false)
  })

  it('should forward object ref to the same DOM node', () => {
    const ref = createRef<TamaguiElement>()
    render(<DomButtonHost hostTestId="with-object-ref" forwardedRef={ref} />)
    const el = screen.getByRole('button', { name: /action/i }) as HTMLElement
    expect(ref.current).toBe(el)
    expect(el.getAttribute('data-testid')).toBe('with-object-ref')
  })

  it('should invoke callback ref with the DOM node on mount and null on unmount', () => {
    const refCallLog = {
      current: null as TamaguiElement | null,
      /** Ordered arguments passed to the forwarded callback ref */
      sequence: [] as Array<TamaguiElement | null>,
    }
    function forwardedCallback(node: TamaguiElement | null): void {
      refCallLog.current = node
      refCallLog.sequence.push(node)
    }

    const { unmount } = render(
      <DomButtonHost hostTestId="cb-ref" forwardedRef={forwardedCallback} />,
    )
    const el = screen.getByRole('button', { name: /action/i })
    expect(refCallLog.sequence).toEqual([el])
    expect(refCallLog.current).toBe(el)

    unmount()
    expect(refCallLog.sequence).toEqual([el, null])
    expect(refCallLog.current).toBeNull()
  })

  it('should apply data-testid on a real div element', () => {
    const { container } = render(<DomDivHost hostTestId="row-host" />)
    const div = container.firstChild as HTMLDivElement
    expect(div.tagName).toBe('DIV')
    expect(div.getAttribute('data-testid')).toBe('row-host')
  })

  it('should update data-testid after in-tree state change without remounting the host', () => {
    render(<ToggleHost />)
    const btn = screen.getByRole('button', { name: /toggle/i }) as HTMLElement
    expect(btn.getAttribute('data-testid')).toBe('first-id')

    act(() => {
      btn.click()
    })
    expect(btn.getAttribute('data-testid')).toBe('second-id')
  })
})
