import { BuyFormContext } from 'pages/Swap/Buy/BuyFormContext'
import { ProviderConnectedView } from 'pages/Swap/Buy/ProviderConnectedView'
import { mockBuyFormContext, mockServiceProvider } from 'pages/Swap/Buy/test/constants'
import { fireEvent, screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('ProviderConnectedView', () => {
  it('should render the component and call callbacks', async () => {
    const closeModal = jest.fn()

    const { container } = await renderAndFlush(
      <BuyFormContext.Provider value={mockBuyFormContext}>
        <ProviderConnectedView
          closeModal={closeModal}
          selectedServiceProvider={mockServiceProvider}
        />
      </BuyFormContext.Provider>,
    )

    expect(container.firstChild).toMatchSnapshot()

    fireEvent.click(screen.getByTestId('ConnectingViewWrapper-close'))
    expect(closeModal).toHaveBeenCalled()
    screen.getByText('Go to the Test Provider tab to continue. It’s safe to close this modal now.')
  })
})
