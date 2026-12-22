import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IconButton, { IconWithConfirmTextButton } from 'components/AccountDrawer/IconButton'
import { Power } from 'react-feather'
import { act } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

/** Off-screen measure node is `aria-hidden`; visible label in TextWrapper is not. */
function getVisibleLabel(text: string): HTMLElement {
  const el = screen
    .getAllByText(text, { exact: true })
    .find((node) => node.getAttribute('aria-hidden') !== 'true')
  if (!el) {
    throw new Error(`No visible label found for: ${text}`)
  }
  return el
}

describe('IconButton', () => {
  it('renders a real button and forwards click', async () => {
    const user = userEvent.setup()
    const onClick = jest.fn()
    await renderAndFlush(<IconButton Icon={Power} data-testid="icon-only" onClick={onClick} />)

    const btn = screen.getByTestId('icon-only')
    expect(btn.tagName).toBe('BUTTON')
    expect(btn.querySelector('svg')).toBeTruthy()

    await user.click(btn)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('renders a link when href is provided', async () => {
    await renderAndFlush(<IconButton Icon={Power} href="https://example.com/wallet" data-testid="icon-link" />)

    const link = screen.getByTestId('icon-link')
    expect(link.tagName).toBe('A')
    expect(link).toHaveAttribute('href', 'https://example.com/wallet')
    expect(link.querySelector('svg')).toBeTruthy()
  })
})

describe('IconWithConfirmTextButton', () => {
  it('expands on first click and calls onConfirm on second click', async () => {
    const user = userEvent.setup()
    const onConfirm = jest.fn()
    const onShowConfirm = jest.fn()

    await renderAndFlush(
      <IconWithConfirmTextButton
        Icon={Power}
        text="Disconnect"
        data-testid="disconnect"
        onConfirm={onConfirm}
        onShowConfirm={onShowConfirm}
      />,
    )

    await user.click(screen.getByTestId('disconnect'))

    await waitFor(() => {
      expect(onShowConfirm).toHaveBeenCalledWith(true)
    })
    expect(getVisibleLabel('Disconnect')).toBeInTheDocument()
    expect(onConfirm).not.toHaveBeenCalled()

    await user.click(screen.getByTestId('disconnect'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
  })

  it('dismisses confirm state on Escape', async () => {
    const user = userEvent.setup()
    const onShowConfirm = jest.fn()

    await renderAndFlush(
      <IconWithConfirmTextButton
        Icon={Power}
        text="Disconnect"
        data-testid="disconnect"
        onConfirm={jest.fn()}
        onShowConfirm={onShowConfirm}
      />,
    )

    await user.click(screen.getByTestId('disconnect'))
    await waitFor(() => expect(getVisibleLabel('Disconnect')).toBeVisible())

    await act(() => {
      fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' })
    })

    await waitFor(() => {
      expect(onShowConfirm).toHaveBeenLastCalledWith(false)
    })
  })

  it('dismisses confirm state when clicking outside', async () => {
    const user = userEvent.setup()
    const onShowConfirm = jest.fn()

    await renderAndFlush(
      <div>
        <span data-testid="outside">outside</span>
        <IconWithConfirmTextButton
          Icon={Power}
          text="Disconnect"
          data-testid="disconnect"
          onConfirm={jest.fn()}
          onShowConfirm={onShowConfirm}
        />
      </div>,
    )

    await user.click(screen.getByTestId('disconnect'))
    await waitFor(() => expect(onShowConfirm).toHaveBeenCalledWith(true))

    await user.click(screen.getByTestId('outside'))

    await waitFor(() => {
      expect(onShowConfirm).toHaveBeenLastCalledWith(false)
    })
  })

  it('dismisses on mouse leave when dismissOnHoverOut is set', async () => {
    const user = userEvent.setup()
    const onShowConfirm = jest.fn()

    await renderAndFlush(
      <IconWithConfirmTextButton
        Icon={Power}
        text="OK"
        data-testid="hover-dismiss"
        onConfirm={jest.fn()}
        onShowConfirm={onShowConfirm}
        dismissOnHoverOut
        dismissOnHoverDurationMs={100}
      />,
    )

    await user.click(screen.getByTestId('hover-dismiss'))
    await waitFor(() => expect(onShowConfirm).toHaveBeenCalledWith(true))

    fireEvent.mouseLeave(screen.getByTestId('hover-dismiss'))

    await waitFor(
      () => {
        expect(onShowConfirm).toHaveBeenLastCalledWith(false)
      },
      { timeout: 3000 },
    )
  })

  it('renders CJK label on a single line after expand (intrinsic measure path)', async () => {
    const user = userEvent.setup()
    const onShowConfirm = jest.fn()
    await renderAndFlush(
      <IconWithConfirmTextButton
        Icon={Power}
        text="断开"
        data-testid="disconnect-cjk"
        onConfirm={jest.fn()}
        onShowConfirm={onShowConfirm}
      />,
    )

    await user.click(screen.getByTestId('disconnect-cjk'))

    await waitFor(() => expect(onShowConfirm).toHaveBeenCalledWith(true))

    const btn = screen.getByTestId('disconnect-cjk')
    await waitFor(() => {
      const el = btn as HTMLButtonElement
      expect(el.style.paddingLeft).toBe('8px')
      expect(el.style.paddingRight).toBe('8px')
    })

    const visible = getVisibleLabel('断开')
    expect(visible.textContent).toBe('断开')
    expect(screen.getAllByText('断开', { exact: true })).toHaveLength(2)
  })
})
