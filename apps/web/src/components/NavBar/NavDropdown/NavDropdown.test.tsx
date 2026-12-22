/**
 * @jest-environment jsdom
 */
jest.mock('ui/src/components/icons/CloseIconWithHover', () => ({
  CloseIconWithHover: (): null => null,
}))

const mockBlurActiveElementBeforeOverlay = jest.fn()

jest.mock('ui/src/components/modal/blurActiveElementBeforeOverlay', () => {
  const actual = jest.requireActual<
    typeof import('ui/src/components/modal/blurActiveElementBeforeOverlay')
  >('ui/src/components/modal/blurActiveElementBeforeOverlay')
  return {
    ...actual,
    blurActiveElementBeforeOverlay: (
      ...args: Parameters<typeof actual.blurActiveElementBeforeOverlay>
    ) => {
      mockBlurActiveElementBeforeOverlay(...args)
      return actual.blurActiveElementBeforeOverlay(...args)
    },
  }
})

import { act, screen } from '@testing-library/react'
import { NavDropdown } from 'components/NavBar/NavDropdown/NavDropdown'
import type { ReactElement, ReactNode } from 'react'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { Popover } from 'ui/src'

function NavDropdownHarness({
  isOpen,
  children,
  dataTestId = 'nav-dropdown-menu',
  padded,
  width,
}: {
  isOpen: boolean
  children: ReactNode
  dataTestId?: string
  padded?: boolean
  width?: number
}): ReactElement {
  return (
    <Popover open={isOpen}>
      <Popover.Trigger>
        <button type="button">nav-dropdown-trigger</button>
      </Popover.Trigger>
      <NavDropdown isOpen={isOpen} dataTestId={dataTestId} padded={padded} width={width}>
        {children}
      </NavDropdown>
    </Popover>
  )
}

describe('NavDropdown', () => {
  beforeEach(() => {
    mockBlurActiveElementBeforeOverlay.mockClear()
  })

  it('should render children when the popover is open', async () => {
    await renderAndFlush(
      <NavDropdownHarness isOpen>
        <span>nav-dropdown-body</span>
      </NavDropdownHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getByText('nav-dropdown-body')).toBeInTheDocument()
  })

  it('should apply data-testid to dropdown content when provided', async () => {
    await renderAndFlush(
      <NavDropdownHarness isOpen dataTestId="trade-menu">
        <span>menu-item</span>
      </NavDropdownHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(screen.getAllByTestId('trade-menu').length).toBeGreaterThanOrEqual(1)
  })

  it('should call blurActiveElementBeforeOverlay when isOpen becomes true', async () => {
    const { rerender } = await renderAndFlush(
      <NavDropdownHarness isOpen={false}>
        <span>nav-dropdown-body</span>
      </NavDropdownHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(mockBlurActiveElementBeforeOverlay).not.toHaveBeenCalled()

    rerender(
      <NavDropdownHarness isOpen>
        <span>nav-dropdown-body</span>
      </NavDropdownHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(mockBlurActiveElementBeforeOverlay).toHaveBeenCalled()
  })

  it('should blur the previously focused element when the dropdown opens', async () => {
    const backgroundInput = document.createElement('input')
    backgroundInput.type = 'text'
    document.body.appendChild(backgroundInput)
    backgroundInput.focus()
    expect(document.activeElement).toBe(backgroundInput)

    await renderAndFlush(
      <NavDropdownHarness isOpen>
        <button type="button">nav-dropdown-focus-target</button>
      </NavDropdownHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    expect(document.activeElement).not.toBe(backgroundInput)
    backgroundInput.remove()
  })

  it('should move focus into dropdown content when opened', async () => {
    await renderAndFlush(
      <NavDropdownHarness isOpen>
        <button type="button">nav-dropdown-focus-target</button>
      </NavDropdownHarness>,
    )

    await act(async () => {
      await Promise.resolve()
    })

    await act(async () => {
      await Promise.resolve()
    })

    const focusTarget = screen.getByRole('button', { name: 'nav-dropdown-focus-target' })
    expect(document.activeElement).toBe(focusTarget)
  })
})
