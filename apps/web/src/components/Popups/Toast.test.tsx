import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Toast } from 'components/Popups/Toast'
import { POPUP_MAX_WIDTH } from 'components/Popups/constants'
import * as React from 'react'
import { Flex, Text } from 'ui/src'
import { expectPopupShellMaxWidth } from 'test-utils/expectPopupShellMaxWidth'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('Toast', () => {
  it('renders compound Toast.Icon / Content / Title / Description / Action / Close', async () => {
    const onRootPress = jest.fn()
    await renderAndFlush(
      <Toast onPress={onRootPress}>
        <Toast.Icon>
          <Flex height={32} width={32} borderRadius="$rounded8" backgroundColor="$accent2" />
        </Toast.Icon>
        <Toast.Content>
          <Flex row alignItems="center" justifyContent="space-between">
            <Toast.Title>Wallet notice</Toast.Title>
            <Toast.Close onPress={jest.fn()} />
          </Flex>
          <Toast.Description>Description copy for the toast body.</Toast.Description>
          <Toast.Action onPress={jest.fn()}>View details</Toast.Action>
        </Toast.Content>
      </Toast>,
    )

    expect(screen.getByText('Wallet notice')).toBeInTheDocument()
    expect(screen.getByText('Description copy for the toast body.')).toBeInTheDocument()
    expect(screen.getByText('View details')).toBeInTheDocument()
    expect(screen.getByLabelText('Close')).toBeInTheDocument()
  })

  it('invokes Toast.Action onPress without firing the root Toast onPress (stopPropagation)', async () => {
    const user = userEvent.setup()
    const onRoot = jest.fn()
    const onAction = jest.fn()
    await renderAndFlush(
      <Toast onPress={onRoot}>
        <Toast.Icon>
          <Text variant="body3">icon</Text>
        </Toast.Icon>
        <Toast.Content>
          <Toast.Title>Title</Toast.Title>
          <Toast.Description>Desc</Toast.Description>
          <Toast.Action onPress={onAction}>Action label</Toast.Action>
        </Toast.Content>
      </Toast>,
    )

    await user.click(screen.getByText('Action label'))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(onRoot).not.toHaveBeenCalled()
  })

  it('invokes Toast.Close onPress without firing the root Toast onPress (stopPropagation)', async () => {
    const user = userEvent.setup()
    const onRoot = jest.fn()
    const onClose = jest.fn()
    await renderAndFlush(
      <Toast onPress={onRoot}>
        <Toast.Icon>
          <Text variant="body3">i</Text>
        </Toast.Icon>
        <Toast.Content>
          <Flex row alignItems="center" justifyContent="space-between">
            <Toast.Title>T</Toast.Title>
            <Toast.Close onPress={onClose} />
          </Flex>
          <Toast.Description>inner</Toast.Description>
        </Toast.Content>
      </Toast>,
    )

    await user.click(screen.getByLabelText('Close'))
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(onRoot).not.toHaveBeenCalled()
  })

  it('invokes root onPress when activating non-close content inside the root touchable', async () => {
    const user = userEvent.setup()
    const onRoot = jest.fn()
    await renderAndFlush(
      <Toast onPress={onRoot}>
        <Toast.Icon>
          <Text variant="body3">ic</Text>
        </Toast.Icon>
        <Toast.Content>
          <Toast.Title>Tap title</Toast.Title>
          <Toast.Description>Tap description</Toast.Description>
        </Toast.Content>
      </Toast>,
    )

    await user.click(screen.getByText('Tap description'))
    expect(onRoot).toHaveBeenCalled()
  })

  it('does not introduce nested native <button> hosts when rendered inside an outer button (Sonner-like)', async () => {
    await renderAndFlush(
      <button type="button">
        <Toast onPress={jest.fn()}>
          <Toast.Icon>
            <Text variant="body3">x</Text>
          </Toast.Icon>
          <Toast.Content>
            <Flex row alignItems="center" justifyContent="space-between">
              <Toast.Title>Nested</Toast.Title>
              <Toast.Close onPress={jest.fn()} />
            </Flex>
            <Toast.Description>d</Toast.Description>
          </Toast.Content>
        </Toast>
      </button>,
    )

    expect(document.querySelectorAll('button')).toHaveLength(1)
  })

  it('caps the shell at POPUP_MAX_WIDTH (CSS max-width) on the status region root', async () => {
    await renderAndFlush(
      <Toast>
        <Toast.Icon>
          <Text variant="body3">w</Text>
        </Toast.Icon>
        <Toast.Content>
          <Toast.Title>Width</Toast.Title>
        </Toast.Content>
      </Toast>,
    )

    const region = screen.getByRole('status')
    expect(POPUP_MAX_WIDTH).toBe(348)
    expectPopupShellMaxWidth(region)
  })
})
