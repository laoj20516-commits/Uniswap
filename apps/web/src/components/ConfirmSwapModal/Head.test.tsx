import { ConfirmModalState } from 'components/ConfirmSwapModal'
import { SwapHead } from 'components/ConfirmSwapModal/Head'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

describe('ConfirmSwapModal/Head', () => {
  it('should render correctly for a classic swap', async () => {
    const { asFragment } = await renderAndFlush(
      <SwapHead
        onDismiss={jest.fn()}
        isLimitTrade={false}
        confirmModalState={ConfirmModalState.REVIEWING}
      />,
    )
    expect(asFragment()).toMatchSnapshot()
    expect(screen.getByText('Review swap')).toBeInTheDocument()
  })

  it('should render correctly for a Limit order', async () => {
    const { asFragment } = await renderAndFlush(
      <SwapHead
        onDismiss={jest.fn()}
        isLimitTrade={true}
        confirmModalState={ConfirmModalState.REVIEWING}
      />,
    )
    expect(asFragment()).toMatchSnapshot()
    expect(screen.getByText('Review limit')).toBeInTheDocument()
  })

  it('should call the close callback', async () => {
    const callback = jest.fn()
    const component = await renderAndFlush(
      <SwapHead
        onDismiss={callback}
        isLimitTrade={false}
        confirmModalState={ConfirmModalState.REVIEWING}
      />,
    )

    const button = component.getByTestId(TestID.ConfirmationCloseIcon)

    fireEvent.click(button)

    expect(callback).toHaveBeenCalled()
  })
})
