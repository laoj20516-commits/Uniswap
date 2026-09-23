import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastRegularSimple } from 'components/Popups/ToastRegularSimple'
import { POPUP_MAX_WIDTH } from 'components/Popups/constants'
import * as React from 'react'
import { Flex, Text } from 'ui/src'
import { expectPopupShellMaxWidth } from 'test-utils/expectPopupShellMaxWidth'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('ToastRegularSimple', () => {
  it('renders one-line string text and icon', async () => {
    await renderAndFlush(
      <ToastRegularSimple
        icon={
          <Flex height={24} width={24} borderRadius="$rounded6" backgroundColor="$accent2" aria-label="chain-icon" />
        }
        text="Switch to Base to continue"
      />,
    )

    expect(screen.getByLabelText('chain-icon')).toBeInTheDocument()
    expect(screen.getByText('Switch to Base to continue')).toBeInTheDocument()
  })

  it('renders rich JSX text (multi-line branch) and still shows the icon', async () => {
    await renderAndFlush(
      <ToastRegularSimple
        icon={<Text variant="body3">ICO</Text>}
        text={
          <Flex gap="$gap4" flexWrap="wrap" flex={1}>
            <Text variant="body2">Bridge unavailable</Text>
            <Text variant="body3" color="$neutral2">
              Try again later.
            </Text>
          </Flex>
        }
      />,
    )

    expect(screen.getByText('ICO')).toBeInTheDocument()
    expect(screen.getByText('Bridge unavailable')).toBeInTheDocument()
    expect(screen.getByText(/Try again later/)).toBeInTheDocument()
  })

  it('invokes onDismiss when the close control is activated', async () => {
    const user = userEvent.setup()
    const onDismiss = jest.fn()
    await renderAndFlush(
      <ToastRegularSimple
        icon={<Text variant="body3">!</Text>}
        text="Dismiss me"
        onDismiss={onDismiss}
      />,
    )

    await user.click(screen.getByLabelText('Close'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('omits the close control when onDismiss is not provided', async () => {
    await renderAndFlush(
      <ToastRegularSimple icon={<Text variant="body3">i</Text>} text="No close" />,
    )

    expect(screen.queryByLabelText('Close')).not.toBeInTheDocument()
  })

  it('caps the shell at POPUP_MAX_WIDTH (CSS max-width) on the status region root', async () => {
    await renderAndFlush(<ToastRegularSimple icon={<Text variant="body3">x</Text>} text="w" />)

    const region = screen.getByRole('status')
    expect(POPUP_MAX_WIDTH).toBe(348)
    expectPopupShellMaxWidth(region)
  })

  it('does not introduce nested native <button> when rendered inside an outer button', async () => {
    await renderAndFlush(
      <button type="button">
        <ToastRegularSimple
          icon={<Text variant="body3">x</Text>}
          text="inside"
          onDismiss={jest.fn()}
        />
      </button>,
    )

    expect(document.querySelectorAll('button')).toHaveLength(1)
  })
})
