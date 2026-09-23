import { MouseFollowTooltip, MouseoverTooltip, TooltipSize } from 'components/Tooltip'
import userEvent from '@testing-library/user-event'
import { act, fireEvent, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { renderInterfaceUI, screen } from 'test-utils/renderInterfaceUI'

jest.mock('lib/hooks/useInterval', () => ({
  __esModule: true,
  default: jest.fn(),
}))

/**
 * Jest: mock react-popper only (avoids flushSync in jsdom). Portal + hover path stay real.
 * Full popper + browser layout: `Tooltip.e2e.test.ts` on `/__playwright__/tooltip`.
 */
jest.mock('react-popper', () => ({
  usePopper: () => ({
    styles: { popper: { position: 'fixed' }, arrow: {} },
    attributes: { popper: { 'data-popper-placement': 'top' }, arrow: {} },
    update: jest.fn(),
  }),
}))

function TooltipFixture({
  text = 'Tooltip help copy',
  disabled = false,
  forceShow = false,
  onOpen,
  timeout,
  size,
  padding,
  hideArrow,
}: {
  text?: ReactNode
  disabled?: boolean
  forceShow?: boolean
  onOpen?: () => void
  timeout?: number
  size?: TooltipSize
  padding?: number
  hideArrow?: boolean
}) {
  return (
    <MouseoverTooltip
      text={<span data-testid="tooltip-body">{text}</span>}
      disabled={disabled}
      forceShow={forceShow}
      onOpen={onOpen}
      timeout={timeout}
      size={size}
      padding={padding}
      hideArrow={hideArrow}
      placement="top"
    >
      <button type="button" data-testid="tooltip-trigger">
        Hover me
      </button>
    </MouseoverTooltip>
  )
}

function getPopoverSurface(body: HTMLElement): HTMLElement {
  const surface = body.parentElement?.parentElement
  if (!surface) {
    throw new Error('Tooltip body is not mounted under Popover surface')
  }
  return surface
}

function getTooltipContainer(body: HTMLElement): HTMLElement {
  const container = body.parentElement
  if (!container) {
    throw new Error('Tooltip body is not mounted under TooltipContainer')
  }
  return container
}

describe('MouseoverTooltip', () => {
  it('should mount tooltip content outside the render root via portal while hidden', () => {
    const { container } = renderInterfaceUI(<TooltipFixture />)

    const body = screen.getByTestId('tooltip-body')
    expect(container).not.toContainElement(body)
    expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'hidden', opacity: '0' })
  })

  it('should reveal portaled tooltip after hovering the anchor', async () => {
    const user = userEvent.setup()
    const { container } = renderInterfaceUI(<TooltipFixture />)

    await user.hover(screen.getByTestId('tooltip-trigger'))

    const body = screen.getByTestId('tooltip-body')
    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    })
    expect(container).not.toContainElement(body)
  })

  it('should hide portaled tooltip after unhovering the anchor when timeout is not set', async () => {
    const user = userEvent.setup()
    renderInterfaceUI(<TooltipFixture />)

    await user.hover(screen.getByTestId('tooltip-trigger'))
    const body = screen.getByTestId('tooltip-body')
    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    })

    await user.unhover(screen.getByTestId('tooltip-trigger'))

    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'hidden', opacity: '0' })
    })
  })

  it('should keep tooltip open when pointer moves from anchor onto tooltip content', async () => {
    renderInterfaceUI(<TooltipFixture />)

    fireEvent.mouseEnter(screen.getByTestId('tooltip-trigger'))
    const body = screen.getByTestId('tooltip-body')
    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    })

    fireEvent.mouseLeave(screen.getByTestId('tooltip-trigger'))
    fireEvent.mouseEnter(body)

    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    })
  })

  it('should show tooltip without hover when forceShow is true', () => {
    const { container } = renderInterfaceUI(<TooltipFixture forceShow />)

    const body = screen.getByTestId('tooltip-body')
    expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    expect(container).not.toContainElement(body)
  })

  it('should render only children when disabled', () => {
    renderInterfaceUI(<TooltipFixture disabled />)

    expect(screen.getByTestId('tooltip-trigger')).toBeInTheDocument()
    expect(screen.queryByTestId('tooltip-body')).not.toBeInTheDocument()
  })

  it('should not render tooltip body when text is empty', () => {
    renderInterfaceUI(
      <MouseoverTooltip text={null} placement="top">
        <button type="button" data-testid="tooltip-trigger">
          Hover me
        </button>
      </MouseoverTooltip>,
    )

    expect(screen.getByTestId('tooltip-trigger')).toBeInTheDocument()
    expect(screen.queryByTestId('tooltip-body')).not.toBeInTheDocument()
  })

  it('should call onOpen when tooltip becomes visible from hover', async () => {
    const onOpen = jest.fn()
    const user = userEvent.setup()
    renderInterfaceUI(<TooltipFixture onOpen={onOpen} />)

    await user.hover(screen.getByTestId('tooltip-trigger'))

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1)
    })
  })

  it('should auto-hide tooltip after timeout elapses', async () => {
    jest.useFakeTimers()
    try {
      renderInterfaceUI(
        <MouseoverTooltip
          text={<span data-testid="tooltip-body-timed">Timed tip</span>}
          timeout={500}
        >
          <button type="button" data-testid="tooltip-trigger-timed">
            Timed
          </button>
        </MouseoverTooltip>,
      )

      const body = screen.getByTestId('tooltip-body-timed')
      fireEvent.mouseEnter(screen.getByTestId('tooltip-trigger-timed'))
      await waitFor(() => {
        expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
      })

      act(() => {
        jest.advanceTimersByTime(500)
      })

      await waitFor(() => {
        expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'hidden', opacity: '0' })
      })
    } finally {
      jest.useRealTimers()
    }
  })

  it('should keep tooltip visible after anchor unhover when timeout is configured', async () => {
    jest.useFakeTimers()
    try {
      renderInterfaceUI(<TooltipFixture timeout={5_000} />)

      fireEvent.mouseEnter(screen.getByTestId('tooltip-trigger'))
      const body = screen.getByTestId('tooltip-body')
      await waitFor(() => {
        expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
      })

      fireEvent.mouseLeave(screen.getByTestId('tooltip-trigger'))

      act(() => {
        jest.advanceTimersByTime(1_000)
      })

      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    } finally {
      jest.useRealTimers()
    }
  })

  it('should apply default Small size padding on tooltip container', async () => {
    const user = userEvent.setup()
    renderInterfaceUI(<TooltipFixture />)

    await user.hover(screen.getByTestId('tooltip-trigger'))

    const body = screen.getByTestId('tooltip-body')
    await waitFor(() => {
      expect(getTooltipContainer(body)).toHaveStyle({ padding: '12px' })
    })
  })

  it('should apply Large size padding on tooltip container', async () => {
    const user = userEvent.setup()
    renderInterfaceUI(<TooltipFixture size={TooltipSize.Large} />)

    await user.hover(screen.getByTestId('tooltip-trigger'))

    const body = screen.getByTestId('tooltip-body')
    await waitFor(() => {
      expect(getTooltipContainer(body)).toHaveStyle({ padding: '16px 20px' })
    })
  })

  it('should apply custom numeric padding on tooltip container', async () => {
    const user = userEvent.setup()
    renderInterfaceUI(<TooltipFixture padding={20} />)

    await user.hover(screen.getByTestId('tooltip-trigger'))

    const body = screen.getByTestId('tooltip-body')
    await waitFor(() => {
      expect(getTooltipContainer(body)).toHaveStyle({ padding: '20px' })
    })
  })

  it('should omit popper arrow when hideArrow is true', async () => {
    const user = userEvent.setup()
    const { container } = renderInterfaceUI(<TooltipFixture hideArrow />)

    await user.hover(screen.getByTestId('tooltip-trigger'))
    await waitFor(() => {
      expect(screen.getByTestId('tooltip-body')).toBeInTheDocument()
    })

    expect(
      container.querySelector('.arrow-top, .arrow-bottom, .arrow-left, .arrow-right'),
    ).toBeNull()
  })
})

describe('MouseFollowTooltip', () => {
  it('should show portaled tooltip when anchor is hovered', async () => {
    renderInterfaceUI(
      <MouseFollowTooltip text={<span data-testid="tooltip-follow-body">Follow tip</span>}>
        <span data-testid="tooltip-follow-trigger">Follow anchor</span>
      </MouseFollowTooltip>,
    )

    fireEvent.mouseEnter(screen.getByTestId('tooltip-follow-trigger'))
    const body = screen.getByTestId('tooltip-follow-body')
    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    })
  })

  it('should hide tooltip after anchor unhover', async () => {
    renderInterfaceUI(
      <MouseFollowTooltip text={<span data-testid="tooltip-follow-body">Follow tip</span>}>
        <span data-testid="tooltip-follow-trigger">Follow anchor</span>
      </MouseFollowTooltip>,
    )

    fireEvent.mouseEnter(screen.getByTestId('tooltip-follow-trigger'))
    const body = screen.getByTestId('tooltip-follow-body')
    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'visible', opacity: '1' })
    })

    fireEvent.mouseLeave(screen.getByTestId('tooltip-follow-trigger'))

    await waitFor(() => {
      expect(getPopoverSurface(body)).toHaveStyle({ visibility: 'hidden', opacity: '0' })
    })
  })

  it('should show tooltip without hover when forceShow is true', () => {
    renderInterfaceUI(
      <MouseFollowTooltip
        forceShow
        text={<span data-testid="tooltip-follow-body">Follow tip</span>}
      >
        <span data-testid="tooltip-follow-trigger">Follow anchor</span>
      </MouseFollowTooltip>,
    )

    expect(getPopoverSurface(screen.getByTestId('tooltip-follow-body'))).toHaveStyle({
      visibility: 'visible',
      opacity: '1',
    })
  })

  it('should not mount tooltip body when disabled', () => {
    renderInterfaceUI(
      <MouseFollowTooltip
        disabled
        text={<span data-testid="tooltip-follow-body">Follow tip</span>}
      >
        <span data-testid="tooltip-follow-trigger">Follow anchor</span>
      </MouseFollowTooltip>,
    )

    fireEvent.mouseEnter(screen.getByTestId('tooltip-follow-trigger'))
    expect(screen.queryByTestId('tooltip-follow-body')).not.toBeInTheDocument()
  })

  it('should call onOpen when tooltip opens from hover', async () => {
    const onOpen = jest.fn()
    renderInterfaceUI(
      <MouseFollowTooltip onOpen={onOpen} text={<span data-testid="tooltip-follow-body">Follow tip</span>}>
        <span data-testid="tooltip-follow-trigger">Follow anchor</span>
      </MouseFollowTooltip>,
    )

    fireEvent.mouseEnter(screen.getByTestId('tooltip-follow-trigger'))

    await waitFor(() => {
      expect(onOpen).toHaveBeenCalledTimes(1)
    })
  })

  it('should position cursor follower from mousemove while tooltip is open', async () => {
    const { container } = renderInterfaceUI(
      <MouseFollowTooltip text={<span data-testid="tooltip-follow-body">Follow tip</span>}>
        <span data-testid="tooltip-follow-trigger">Follow anchor</span>
      </MouseFollowTooltip>,
    )

    fireEvent.mouseEnter(screen.getByTestId('tooltip-follow-trigger'))
    await waitFor(() => {
      expect(getPopoverSurface(screen.getByTestId('tooltip-follow-body'))).toHaveStyle({
        visibility: 'visible',
        opacity: '1',
      })
    })

    act(() => {
      fireEvent.mouseMove(document, { clientX: 120, clientY: 80 })
    })

    const follower = Array.from(container.querySelectorAll('div')).find(
      (el) => getComputedStyle(el).position === 'fixed' && getComputedStyle(el).pointerEvents === 'none',
    )
    expect(follower).toBeDefined()
    await waitFor(() => {
      expect(follower).toHaveStyle({ left: '120px', top: '96px' })
    })
  })

  it('should remove mousemove listener after anchor unhover', async () => {
    const addSpy = jest.spyOn(document, 'addEventListener')
    const removeSpy = jest.spyOn(document, 'removeEventListener')

    renderInterfaceUI(
      <MouseFollowTooltip text={<span data-testid="tooltip-follow-body">Follow tip</span>}>
        <span data-testid="tooltip-follow-trigger">Follow anchor</span>
      </MouseFollowTooltip>,
    )

    fireEvent.mouseEnter(screen.getByTestId('tooltip-follow-trigger'))
    await waitFor(() => {
      expect(addSpy).toHaveBeenCalledWith('mousemove', expect.any(Function))
    })

    fireEvent.mouseLeave(screen.getByTestId('tooltip-follow-trigger'))

    await waitFor(() => {
      expect(removeSpy).toHaveBeenCalledWith('mousemove', expect.any(Function))
    })

    addSpy.mockRestore()
    removeSpy.mockRestore()
  })
})
